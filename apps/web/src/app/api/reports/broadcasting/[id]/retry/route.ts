import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { safeGetMessages } from '@/server/reports/locale-messages';
import { redis } from '@/server/redis';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { retryBroadcastRun } from '@/server/services/report-broadcasting.service';
import { requireBroadcast } from '@/server/services/report-acl.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Re-queue only the failed recipients of a finished broadcast.
export const POST = withAuth(async ({ claims, params }) => {
  await requireBroadcast({ userId: claims.sub, roles: claims.roles });

  await consumeRateLimit(redis, { name: 'report-broadcasting-start', points: 5, duration: 3600 }, claims.sub);

  const { id } = await params as { id: string };

  const retried = await retryBroadcastRun(id, await safeGetMessages());

  return json({ ok: true, broadcastId: id, retried });
}, { csrf: true });
