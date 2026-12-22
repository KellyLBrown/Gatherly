import type { Env } from './env';
import { isLocal } from './env';
import { fail } from './validation';

// Chat has a scope check before generating a reply. Research checks scope while
// planning targeted queries, searches the web, and evaluates the resulting evidence.
// These application-wide quotas are conservative request limits, not billing amounts.
export async function reserveAiUsage(env: Env, userId: string, action: string) {
  if (isLocal(env) || !['chat', 'research'].includes(action)) return;
  const weight = action === 'research' ? 6 : 2;
  const day = new Date().toISOString().slice(0, 10);
  const month = day.slice(0, 7);
  // Reserve all three counters in one SQLite statement. A rejected reservation
  // leaves every counter untouched, including under concurrent requests.
  const reserved = await env.DB.prepare(
    `WITH requested(bucket,cap) AS (VALUES (?,60),(?,150),(?,1500))
    INSERT INTO ai_usage(bucket,units)
    SELECT bucket, ? FROM requested WHERE NOT EXISTS (
      SELECT 1 FROM requested r LEFT JOIN ai_usage u ON u.bucket=r.bucket
      WHERE COALESCE(u.units,0)+?>r.cap
    ) ON CONFLICT(bucket) DO UPDATE SET units=units+excluded.units RETURNING bucket`,
  )
    .bind(`user:${userId}:${day}`, `app:${day}`, `app:${month}`, weight, weight)
    .all<{ bucket: string }>();
  if (reserved.results.length !== 3)
    fail(
      429,
      'Gatherly has reached its AI usage limit. Your event is saved; please try again later.',
    );
}
