import { withAuth } from '@/server/http/with-auth';
import { enforce } from '@/server/auth/acl';
import { json } from '@/server/http/response';
import { ForbiddenError } from '@/server/http/errors';
import { MONITORED_QUEUES } from '@/server/queues/monitored';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ claims }) => {
  const allowed = await enforce(claims.roles, 'admin:queues', 'read');
  if (!allowed) throw new ForbiddenError();

  // Reuse the producer queue singletons (no per-request Queue create/close).
  // One round-trip per queue via getJobCounts(...) instead of a call per state.
  const stats = await Promise.all(
    MONITORED_QUEUES.map(async ({ name, queue }) => {
      const [counts, isPaused] = await Promise.all([
        queue.getJobCounts(
          'active',
          'waiting',
          'delayed',
          'paused',
          'completed',
          'failed',
        ),
        queue.isPaused(),
      ]);
      return {
        name,
        active: counts.active ?? 0,
        waiting: counts.waiting ?? 0,
        delayed: counts.delayed ?? 0,
        paused: counts.paused ?? 0,
        completed: counts.completed ?? 0,
        failed: counts.failed ?? 0,
        isPaused,
      };
    }),
  );

  return json({ queues: stats, ts: new Date().toISOString() });
});
