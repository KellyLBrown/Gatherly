import type { EventAgent } from './event-agent';
export interface Env {
  DB: D1Database;
  EVENTS: DurableObjectNamespace<EventAgent>;
  ASSETS: Fetcher;
  AI?: Ai;
  EMAIL?: SendEmail;
  LOCAL_PREVIEW: string;
  PUBLIC_URL?: string;
  EMAIL_FROM?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET?: string;
  AUTH_SECRET?: string;
  AI_GATEWAY?: string;
}
export const isLocal = (env: Env) => env.LOCAL_PREVIEW === 'true';
