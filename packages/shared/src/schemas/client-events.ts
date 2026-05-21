import { z } from 'zod';

// Maximum number of events per batch (matches client-side flush threshold).
export const CLIENT_EVENTS_MAX_BATCH = 20;

export const ClientEventTypeSchema = z.enum([
  'page.view',
  'form.submit',
  'action.click',
]);

export const ClientEventSchema = z
  .object({
    eventType: ClientEventTypeSchema,
    name: z.string().min(1).max(200),
    path: z.string().min(1).max(500),
    timestamp: z.number().int().nonnegative(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

export const ClientEventsPayloadSchema = z
  .object({
    events: z.array(ClientEventSchema).min(1).max(CLIENT_EVENTS_MAX_BATCH),
  })
  .strict();

export type ClientTrackingEventType = z.infer<typeof ClientEventTypeSchema>;
export type ClientTrackingEvent = z.infer<typeof ClientEventSchema>;
export type ClientEventsPayload = z.infer<typeof ClientEventsPayloadSchema>;

// PII redaction — pure helper used by both the client store (`addEvent`)
// and the server route handler (defense in depth). Keys matching the
// redact list (case-insensitive) at any depth are replaced with
// `[REDACTED]`. Arrays are walked element-wise. Primitives pass through.
const REDACT_KEYS = new Set<string>([
  'password',
  'token',
  'authorization',
  'cookie',
  'jwttoken',
]);

const REDACTED = '[REDACTED]';
const MAX_DEPTH = 8;

export function stripPII(
  metadata: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  if (metadata === undefined) return undefined;
  return stripObject(metadata, 0);
}

function stripObject(
  obj: Record<string, unknown>,
  depth: number,
): Record<string, unknown> {
  if (depth > MAX_DEPTH) return {};
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (REDACT_KEYS.has(key.toLowerCase())) {
      out[key] = REDACTED;
      continue;
    }
    out[key] = stripValue(value, depth + 1);
  }
  return out;
}

function stripValue(value: unknown, depth: number): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((v) => stripValue(v, depth + 1));
  }
  return stripObject(value as Record<string, unknown>, depth);
}
