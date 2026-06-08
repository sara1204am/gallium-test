import { Queue } from 'bullmq';
import { bullmqConnection } from '@/server/redis';
import { withAuth } from '@/server/http/with-auth';
import { enforce } from '@/server/auth/acl';
import { json } from '@/server/http/response';
import { ForbiddenError } from '@/server/http/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const QUEUE_NAMES = [
  'email',
  'notification',
  'dms-scan',
  'report',
  'embed-beneficiary',
  'embed-dms-chunk',
  'embed-library',
  'entity-audit',
  'system-settings',
] as const;

export const GET = withAuth(async ({ claims }) => {
  const allowed = await enforce(claims.roles, 'admin:queues', 'read');
  if (!allowed) throw new ForbiddenError();

  const connection = bullmqConnection.connection;
  const stats = await Promise.all(
    QUEUE_NAMES.map(async (name) => {
      const q = new Queue(name, { connection });
      const [waiting, active, completed, failed, delayed, paused] = await Promise.all([
        q.getWaitingCount(),
        q.getActiveCount(),
        q.getCompletedCount(),
        q.getFailedCount(),
        q.getDelayedCount(),
        q.getJobCounts('paused').then((c) => c.paused ?? 0),
      ]);
      await q.close();
      return { name, waiting, active, completed, failed, delayed, paused };
    }),
  );

  return json({ queues: stats, ts: new Date().toISOString() });
});
