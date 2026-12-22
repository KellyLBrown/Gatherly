import { z } from 'zod';
import { isPrivateOrLocalHost } from 'agents/webfetch';
import { timezones } from '../shared';

export class AppError extends Error {
  public status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
export const fail = (status: number, message: string): never => {
  throw new AppError(status, message);
};
export const emailSchema = z.string().trim().toLowerCase().email().max(254);
const date = z
  .string()
  .refine(
    (value) =>
      !value ||
      (/^\d{4}-\d{2}-\d{2}$/.test(value) &&
        !Number.isNaN(Date.parse(value)) &&
        new Date(value).toISOString().slice(0, 10) === value),
    'Enter a valid date',
  );
export const briefSchema = z.object({
  title: z.string().trim().min(1).max(100),
  occasion: z.string().trim().max(120),
  location: z.string().trim().max(200),
  date,
  time: z.string().refine((value) => !value || /^([01]\d|2[0-3]):[0-5]\d$/.test(value)),
  timezone: z.enum(timezones as [string, ...string[]]),
  timezoneConfirmed: z.boolean().default(false),
  budget: z.number().min(0).max(1000000).nullable(),
  budgetKind: z.enum(['per-person', 'total']).nullable(),
  budgetFlexible: z.boolean().default(false),
  vibe: z.string().trim().max(500),
  headcount: z.number().int().min(1).max(200).nullable(),
  organizerAttending: z.boolean().default(true),
  requirements: z.string().trim().max(1000),
  planningNotes: z.string().trim().max(2000).default(''),
  description: z.string().trim().max(2000),
});
export const inviteSchema = z.object({
  name: z.string().trim().max(80),
  email: emailSchema.or(z.literal('')),
});
export const optionSchema = z.object({
  name: z.string().trim().min(1).max(160),
  category: z.string().trim().max(60),
  description: z.string().trim().max(1000),
  address: z.string().trim().max(250),
  price: z.number().min(0).max(1000000).nullable(),
  priceKind: z.enum(['published', 'estimate', 'unknown']),
  priceNote: z.string().max(300),
  website: z.string().max(1500),
  phone: z.string().max(60),
  reservation: z.string().max(500),
  hours: z.string().max(300),
  sources: z.array(z.object({ title: z.string().max(200), url: z.string().max(1500) })).max(5),
});
export function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) fail(400, result.error.issues[0]?.message || 'Invalid input');
  return result.data!;
}
export function safeUrl(value: string) {
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') &&
      !url.username &&
      !url.password &&
      !isPrivateOrLocalHost(url.hostname)
      ? url.toString()
      : '';
  } catch {
    return '';
  }
}
export function id() {
  return crypto.randomUUID();
}
export function token() {
  return Array.from(crypto.getRandomValues(new Uint8Array(24)), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('');
}
export async function digest(value: string) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))),
    (n) => n.toString(16).padStart(2, '0'),
  ).join('');
}
export const now = () => new Date().toISOString();
