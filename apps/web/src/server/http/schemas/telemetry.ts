import { z } from 'zod';

// TELE-002 — sync telemetry ingest batch.
//
// A bounded array of client telemetry events. Event names are an open string
// (capped) rather than a strict enum so a newer client can report an event the
// server has not yet learned about without 400ing the whole batch. Sizes mirror
// the sync_telemetry_event columns.
export const telemetryEventSchema = z
  .object({
    event: z.string().min(1).max(50),
    entityType: z.string().max(50).optional(),
    latencyMs: z.number().int().nonnegative().max(600_000).optional(),
    valueStr: z.string().max(200).optional(),
    occurredAt: z.string().datetime(),
  })
  .strict();
export type TelemetryEventInput = z.infer<typeof telemetryEventSchema>;

// Batch matches the client's BATCH_SIZE (20); allow a little headroom.
export const telemetryBatchSchema = z.array(telemetryEventSchema).min(1).max(50);
export type TelemetryBatchInput = z.infer<typeof telemetryBatchSchema>;
