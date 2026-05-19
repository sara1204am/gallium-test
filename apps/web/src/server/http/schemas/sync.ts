import { z } from 'zod';

const SUPPORTED_ENTITY_TYPES = ['beneficiary'] as const;

// Loose `fields` shape — the service whitelists per-entity before applying.
// We bound size to keep a flooding client from blowing memory.
const opSchema = z.object({
  opId: z.string().min(8).max(50),
  entityType: z.enum(SUPPORTED_ENTITY_TYPES),
  entityId: z.string().min(1).max(50),
  kind: z.enum(['create', 'update', 'delete']),
  fields: z.record(z.unknown()),
  baseVersion: z.number().int().nonnegative().nullable(),
  authoredAt: z.number().int().positive(),
  deviceId: z.string().max(80).optional(),
}).strict();

export const pushSchema = z.object({
  ops: z.array(opSchema).min(1).max(50), // matches spec: 50 ops / 24h / push
}).strict();
export type PushRequest = z.infer<typeof pushSchema>;
export type SyncOpInput = z.infer<typeof opSchema>;

export const pullQuerySchema = z.object({
  entityType: z.enum(SUPPORTED_ENTITY_TYPES),
  since: z.string().datetime().nullable().optional(),
  limit: z.coerce.number().int().min(1).max(500).default(200),
}).strict();
export type PullQuery = z.infer<typeof pullQuerySchema>;

export const resolveConflictSchema = z.object({
  resolution: z.enum(['kept_current', 'accepted_proposed', 'merged', 'dropped']),
  // When resolution=merged the client sends the explicit final value the
  // user picked; the server enqueues a fresh op with that value.
  value: z.unknown().optional(),
}).strict();
export type ResolveConflictInput = z.infer<typeof resolveConflictSchema>;
