import { getAgentByName } from 'agents';
import type { Env } from './env';
import { isLocal } from './env';
import { demoSignIn, getUser, requestCode, requireUser, signOut, verifyCode } from './auth';
import { AppError, fail, id } from './validation';
export { EventAgent } from './event-agent';

const http = (value: unknown, status = 200, cookie?: string) =>
  Response.json(value, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      ...(cookie ? { 'Set-Cookie': cookie } : {}),
    },
  });
async function requestBody(request: Request): Promise<unknown> {
  if (!request.headers.get('content-type')?.includes('application/json'))
    fail(415, 'Expected a JSON request.');
  const reader = request.body?.getReader();
  if (!reader) return {};
  let length = 0;
  let content = '';
  const decoder = new TextDecoder();
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    length += part.value.byteLength;
    if (length > 64 * 1024) {
      await reader.cancel();
      fail(413, 'Request is too large.');
    }
    content += decoder.decode(part.value, { stream: true });
  }
  try {
    return JSON.parse(content + decoder.decode());
  } catch {
    return fail(400, 'Invalid JSON.');
  }
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (isLocal(env) && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
      return http({ error: 'Local preview is restricted to localhost.' }, 403);
    if (!url.pathname.startsWith('/api/')) {
      const asset = await env.ASSETS.fetch(request);
      const response = new Response(asset.body, asset);
      response.headers.set('Referrer-Policy', 'no-referrer');
      response.headers.set('X-Content-Type-Options', 'nosniff');
      response.headers.set('X-Frame-Options', 'DENY');
      return response;
    }
    try {
      const method = request.method;
      if (!['GET', 'POST'].includes(method)) fail(405, 'Method not allowed.');
      const origin = request.headers.get('Origin');
      if (
        method === 'POST' &&
        ((origin && origin !== url.origin) ||
          request.headers.get('Sec-Fetch-Site') === 'cross-site')
      )
        fail(403, 'Cross-site request blocked.');
      if (url.pathname === '/api/config' && method === 'GET')
        return http({ local: isLocal(env), turnstileSiteKey: env.TURNSTILE_SITE_KEY || '' });
      if (url.pathname === '/api/session' && method === 'GET')
        return http({ user: await getUser(request, env) });
      if (url.pathname === '/api/auth/request' && method === 'POST')
        return http(await requestCode(request, env, await requestBody(request)));
      if (url.pathname === '/api/auth/verify' && method === 'POST') {
        const result = await verifyCode(env, await requestBody(request));
        return http({ user: result.user }, 200, result.cookie);
      }
      if (url.pathname === '/api/auth/demo' && method === 'POST') {
        const result = await demoSignIn(env);
        return http({ user: result.user }, 200, result.cookie);
      }
      if (url.pathname === '/api/auth/logout' && method === 'POST')
        return http({}, 200, await signOut(request, env));
      const user = await requireUser(request, env);
      if (url.pathname === '/api/events' && method === 'POST') {
        const count = await env.DB.prepare('SELECT count(*) AS n FROM events WHERE owner_id=?')
          .bind(user.id)
          .first<number>('n');
        if ((count || 0) >= 50) fail(429, 'You have reached the beta event limit.');
        const eventId = id();
        const event = await getAgentByName(env.EVENTS, eventId);
        if (!isLocal(env) && !env.PUBLIC_URL) fail(503, 'The event service is not configured.');
        await event.initialize(
          eventId,
          user,
          isLocal(env) ? url.origin : new URL(env.PUBLIC_URL!).origin,
        );
        await env.DB.prepare('INSERT INTO events(id,owner_id,created_at) VALUES(?,?,?)')
          .bind(eventId, user.id, Date.now())
          .run();
        return http({ id: eventId }, 201);
      }
      if (url.pathname === '/api/events' && method === 'GET') {
        const rows = await env.DB.prepare(
          'SELECT id FROM events WHERE owner_id=? ORDER BY created_at DESC LIMIT 50',
        )
          .bind(user.id)
          .all<{ id: string }>();
        const events = await Promise.all(
          rows.results.map(
            async (row) =>
              JSON.parse(
                await (await getAgentByName(env.EVENTS, row.id)).execute(user, 'summary', '{}'),
              ) as { ok: boolean; data?: unknown },
          ),
        );
        return http(events.filter((event) => event.ok).map((event) => event.ok && event.data));
      }
      const route = url.pathname.match(/^\/api\/events\/([a-f\d-]{36})(?:\/([a-z-]+))?$/i);
      if (route) {
        const eventId = route[1];
        const action = route[2] || 'get';
        if (method === 'GET' && !['get', 'guest'].includes(action))
          fail(405, 'Method not allowed.');
        if (method === 'POST' && ['get', 'guest', 'summary'].includes(action))
          fail(405, 'Method not allowed.');
        const row = await env.DB.prepare('SELECT owner_id FROM events WHERE id=?')
          .bind(eventId)
          .first<{ owner_id: string }>();
        if (!row) fail(404, 'Event not found.');
        if (
          !['join', 'guest', 'rsvp', 'post', 'guest-post'].includes(action) &&
          row!.owner_id !== user.id
        )
          fail(403, 'Only the organizer can access the planning workspace.');
        const event = await getAgentByName(env.EVENTS, eventId);
        const body = method === 'POST' ? await requestBody(request) : {};
        const result = JSON.parse(await event.execute(user, action, JSON.stringify(body))) as {
          ok: boolean;
          data?: unknown;
          status?: number;
          message?: string;
        };
        return result.ok ? http(result.data) : http({ error: result.message }, result.status);
      }
      return http({ error: 'Not found' }, 404);
    } catch (error) {
      if (error instanceof AppError) return http({ error: error.message }, error.status);
      console.error('Gatherly request failed', error instanceof Error ? error.name : 'unknown');
      return http({ error: 'We could not complete that request. Please try again.' }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
