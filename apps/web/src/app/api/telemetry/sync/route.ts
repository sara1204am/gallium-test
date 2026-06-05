// POST /api/telemetry/sync — ingest a batch of client sync telemetry events
// (TELE-002). Best-effort append into sync_telemetry_event. Rate-limited to
// 100 events/min/user (matching the client guard) as defence-in-depth; over the
// limit the batch is rejected with 429 rather than partially written.
import { ValidationError } from '@/server/http/errors';
import { error, json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { telemetryBatchSchema } from '@/server/http/schemas/telemetry';
import { insertTelemetryEvents } from '@/server/repositories/sync-telemetry.repository';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx, claims }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const batch = telemetryBatchSchema.parse(raw);

  // 100 events/min/user. Consume one point per event so a burst of small
  // batches is limited the same as one large batch.
  try {
    for (let i = 0; i < batch.length; i++) {
      await consumeRateLimit(
        ctx.redis,
        { name: 'telemetry-sync', points: 100, duration: 60 },
        claims.sub,
      );
    }
  } catch {
    return error(429, 'telemetry_rate_limited');
  }

  const inserted = await insertTelemetryEvents(
    ctx.prisma,
    { userId: claims.sub },
    batch.map((e) => ({
      event: e.event,
      entityType: e.entityType,
      latencyMs: e.latencyMs,
      valueStr: e.valueStr,
      occurredAt: new Date(e.occurredAt),
    })),
  );

  return json({ inserted });
});
