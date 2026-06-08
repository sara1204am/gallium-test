import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { safeGetMessages } from '@/server/reports/locale-messages';
import { NotFoundError, ValidationError } from '@/server/http/errors';
import { prisma } from '@/server/prisma';
import { redis } from '@/server/redis';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { retryFailedBroadcast } from '@/server/reports/scheduler/broadcaster';
import { requireBroadcast } from '@/server/services/report-acl.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Re-queue only the failed recipients of a finished broadcast.
export const POST = withAuth(async ({ claims, params }) => {
  await requireBroadcast({ userId: claims.sub, roles: claims.roles });

  await consumeRateLimit(redis, { name: 'report-broadcasting-start', points: 5, duration: 3600 }, claims.sub);

  const { id } = await params as { id: string };

  const broadcasting = await prisma.broadcasting.findUnique({ where: { id } });
  if (!broadcasting) throw new NotFoundError('broadcasting_not_found');
  if (!['done', 'failed', 'cancelled'].includes(broadcasting.status)) {
    throw new ValidationError({ code: 'invalid_state', message: `Cannot retry a broadcasting in status: ${broadcasting.status}` });
  }

  const retried = await retryFailedBroadcast(id, await safeGetMessages());
  if (retried === 0) throw new ValidationError({ code: 'no_failed_recipients' });

  return json({ ok: true, broadcastId: id, retried });
}, { csrf: true });
