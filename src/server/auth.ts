import type { User } from '../shared';
import type { Env } from './env';
import { isLocal } from './env';
import { AppError, digest, emailSchema, fail, id, parse, token } from './validation';
import { z } from 'zod';

const cookieName = 'gatherly_session';
const sessionLifetime = 30 * 86400_000;
function sessionCookie(value: string, env: Env, maxAge: number) {
  return `${cookieName}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${isLocal(env) ? '' : '; Secure'}`;
}
function cookie(request: Request) {
  return request.headers
    .get('Cookie')
    ?.split(';')
    .map((x) => x.trim())
    .find((x) => x.startsWith(`${cookieName}=`))
    ?.slice(cookieName.length + 1);
}
export async function getUser(request: Request, env: Env): Promise<User | null> {
  const value = cookie(request);
  if (!value || value.length !== 48) return null;
  return env.DB.prepare(
    'SELECT u.id, u.email FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.digest = ? AND s.expires_at > ?',
  )
    .bind(await digest(value), Date.now())
    .first<User>();
}
export async function requireUser(request: Request, env: Env) {
  const user = await getUser(request, env);
  if (!user) throw new AppError(401, 'Verify your email to continue.');
  return user;
}
async function signIn(email: string, env: Env) {
  await env.DB.prepare('INSERT OR IGNORE INTO users (id,email,created_at) VALUES (?,?,?)')
    .bind(id(), email, Date.now())
    .run();
  const user = await env.DB.prepare('SELECT id,email FROM users WHERE email=?')
    .bind(email)
    .first<User>();
  if (!user) fail(500, 'Could not sign in.');
  const secret = token();
  await env.DB.prepare('INSERT INTO sessions (digest,user_id,expires_at) VALUES (?,?,?)')
    .bind(await digest(secret), user!.id, Date.now() + sessionLifetime)
    .run();
  return { user: user!, cookie: sessionCookie(secret, env, sessionLifetime / 1000) };
}
async function codeDigest(env: Env, challenge: string, code: string) {
  if (!isLocal(env) && !env.AUTH_SECRET) fail(503, 'Sign-in is temporarily unavailable.');
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(env.AUTH_SECRET || 'local-preview-only'),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return Array.from(
    new Uint8Array(
      await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${challenge}:${code}`)),
    ),
    (x) => x.toString(16).padStart(2, '0'),
  ).join('');
}
export async function sendEmail(env: Env, to: string, subject: string, text: string) {
  if (isLocal(env)) return;
  if (!env.EMAIL || !env.EMAIL_FROM) fail(503, 'Email delivery is not configured.');
  try {
    await env.EMAIL!.send({
      from: { email: env.EMAIL_FROM!, name: 'Gatherly' },
      to,
      subject,
      text,
    });
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'E_RECIPIENT_PLAN_RESTRICTED') {
      fail(403, 'Gatherly is in private testing. This email address has not been enabled yet.');
    }
    throw error;
  }
}
export async function checkTurnstile(env: Env, request: Request, response: string) {
  if (isLocal(env)) return;
  if (!env.TURNSTILE_SECRET || !response) fail(400, 'Please complete the security check.');
  const result = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: new URLSearchParams({
      secret: env.TURNSTILE_SECRET!,
      response,
      remoteip: request.headers.get('CF-Connecting-IP') || '',
    }),
  });
  const verification = await result.json<{ success: boolean; hostname?: string }>();
  if (
    !verification.success ||
    (env.PUBLIC_URL && verification.hostname !== new URL(env.PUBLIC_URL).hostname)
  )
    fail(400, 'Security check failed. Try again.');
}
export async function requestCode(request: Request, env: Env, body: unknown) {
  const input = parse(
    z.object({ email: emailSchema, turnstile: z.string().max(2048).optional() }),
    body,
  );
  await checkTurnstile(env, request, input.turnstile || '');
  const time = Date.now();
  const address = await digest(
    `${env.AUTH_SECRET || 'local'}:${request.headers.get('CF-Connecting-IP') || 'local'}`,
  );
  const recent = await env.DB.prepare(
    'SELECT count(*) AS n FROM challenges WHERE email=? AND created_at>?',
  )
    .bind(input.email, time - 300_000)
    .first<number>('n');
  const ipRecent = await env.DB.prepare(
    'SELECT count(*) AS n FROM challenges WHERE address_hash=? AND created_at>?',
  )
    .bind(address, time - 300_000)
    .first<number>('n');
  if ((recent || 0) >= 4 || (!isLocal(env) && (ipRecent || 0) >= 20))
    fail(429, 'Too many codes requested. Try again in a few minutes.');
  const challenge = id();
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0');
  await env.DB.prepare(
    'INSERT INTO challenges (id,email,digest,expires_at,created_at,address_hash) VALUES (?,?,?,?,?,?)',
  )
    .bind(
      challenge,
      input.email,
      await codeDigest(env, challenge, code),
      time + 600_000,
      time,
      address,
    )
    .run();
  await sendEmail(
    env,
    input.email,
    'Your Gatherly verification code',
    `Your Gatherly code is ${code}. It expires in 10 minutes. If you did not request this code, you can ignore this email.`,
  );
  return { challenge, ...(isLocal(env) ? { previewCode: code } : {}) };
}
export async function verifyCode(env: Env, body: unknown) {
  const input = parse(
    z.object({ challenge: z.string().uuid(), code: z.string().regex(/^\d{6}$/) }),
    body,
  );
  const time = Date.now();
  const result = await env.DB.prepare(
    'UPDATE challenges SET consumed=1,attempts=attempts+1 WHERE id=? AND digest=? AND expires_at>? AND attempts<5 AND consumed=0 RETURNING email',
  )
    .bind(input.challenge, await codeDigest(env, input.challenge, input.code), time)
    .first<{ email: string }>();
  if (!result) {
    await env.DB.prepare(
      'UPDATE challenges SET attempts=attempts+1 WHERE id=? AND consumed=0 AND attempts<5',
    )
      .bind(input.challenge)
      .run();
    fail(400, 'That code is incorrect or expired. Request a new code if needed.');
  }
  return signIn(result!.email, env);
}
export async function signOut(request: Request, env: Env) {
  const value = cookie(request);
  if (value)
    await env.DB.prepare('DELETE FROM sessions WHERE digest=?')
      .bind(await digest(value))
      .run();
  return sessionCookie('', env, 0);
}
export async function demoSignIn(env: Env) {
  if (!isLocal(env)) fail(404, 'Not found');
  return signIn('alex@gatherly.example', env);
}
