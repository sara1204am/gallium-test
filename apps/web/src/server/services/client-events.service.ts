// Service: persist client-side tracking events into `unified_application_log`.
//
// Called only by `POST /api/log/client-events`. The route handler has already
// authenticated the request via `withAuth`, so `ctx.user?.id` is the JWT
// subject (the user we attribute the events to).
//
// PII is stripped here a second time — the client store also strips on
// `addEvent`, but we cannot trust the client, so we re-apply the same filter
// on ingestion (defense in depth).
import { stripPII, type ClientTrackingEvent } from '@ga10/shared';
import type { RequestContext } from '../http/context';

const MODULE_NAME = 'frontend-tracking';

interface UnifiedAppLogRow {
  userId?: string;
  ipAddress?: string;
  module: string;
  actionType: string;
  level: string;
  metadata: Record<string, unknown>;
}

export async function recordClientTrackingEvents(
  ctx: RequestContext,
  events: ClientTrackingEvent[],
): Promise<void> {
  if (events.length === 0) return;

  const userId = ctx.user?.id;
  const ipAddress = ctx.ip;

  const rows: UnifiedAppLogRow[] = events.map((event) => {
    const cleanedExtra = stripPII(event.metadata) ?? {};
    const metadata: Record<string, unknown> = {
      name: event.name,
      path: event.path,
      timestamp: event.timestamp,
      ...cleanedExtra,
    };
    const base: UnifiedAppLogRow = {
      module: MODULE_NAME,
      actionType: event.eventType,
      level: 'info',
      metadata,
    };
    if (userId) base.userId = userId;
    if (ipAddress) base.ipAddress = ipAddress;
    return base;
  });

  // Cast to the Prisma `createMany` shape. We avoid importing the `Prisma`
  // namespace value directly because the workspace's @prisma/client default
  // export does not surface it cleanly under TS strict mode (see
  // marketplace.service.ts / sync.service.ts for the same pre-existing
  // limitation). The runtime payload is a plain object — Prisma serialises
  // `metadata` to JSON via its `Json?` column type.
  // AI: cast needed because `Prisma.unified_application_logCreateManyInput`
  // is not exported under the current strict TS config.
  await ctx.prisma.unified_application_log.createMany({
    data: rows as never,
    skipDuplicates: false,
  });
}
