import { SimpleIntervalJob, Task } from 'toad-scheduler';
import { prisma } from '../prisma';
import { redis } from '../redis';
import { logger } from '../logger';

// A broadcast is "stalled" when it is still `running` but nothing has been
// processed for this long — almost always because no worker is consuming the
// queue (or the report-generate step it waits on is dead). We finalize it as
// `failed` and mark the unsent recipients failed, so it stops hanging at
// "running · 0 sent" forever and the UI shows a terminal state.
const STALE_MS = 15 * 60_000; // 15 min with no progress

async function reapStalledBroadcasts(): Promise<void> {
  const now = Date.now();

  let running: Array<{ id: string; sentCount: number; totalCount: number; startedAt: Date | null; createdAt: Date }> = [];
  try {
    running = await prisma.broadcasting.findMany({
      where: { status: 'running' },
      select: { id: true, sentCount: true, totalCount: true, startedAt: true, createdAt: true },
    });
  } catch (err) {
    logger.warn({ err }, 'broadcast-reaper: could not load running broadcasts');
    return;
  }

  for (const bc of running) {
    // Last activity = the most recent recipient processed, else when it started.
    const lastRecipient = await prisma.broadcastRecipient.findFirst({
      where: { broadcastingId: bc.id, processedAt: { not: null } },
      orderBy: { processedAt: 'desc' },
      select: { processedAt: true },
    });
    const lastActivity = (lastRecipient?.processedAt ?? bc.startedAt ?? bc.createdAt).getTime();
    if (now - lastActivity < STALE_MS) continue; // still progressing — leave it alone

    try {
      const pendingFailed = await prisma.broadcastRecipient.updateMany({
        where: { broadcastingId: bc.id, status: 'pending' },
        data: { status: 'failed', errorMessage: 'broadcast_stalled_no_worker', processedAt: new Date() },
      });
      const updated = await prisma.broadcasting.update({
        where: { id: bc.id },
        data: { status: 'failed', failedCount: { increment: pendingFailed.count }, completedAt: new Date() },
      });
      // Push a terminal event so any open SSE client closes and reflects the state.
      await redis.publish(
        `broadcast:${bc.id}`,
        JSON.stringify({
          broadcastId: bc.id,
          sentCount: updated.sentCount,
          failedCount: updated.failedCount,
          totalCount: updated.totalCount,
          done: true,
        }),
      );
      logger.warn(
        { broadcastId: bc.id, stalledMs: now - lastActivity, failed: pendingFailed.count },
        'broadcast-reaper: finalized stalled broadcast as failed',
      );
    } catch (err) {
      logger.error({ err, broadcastId: bc.id }, 'broadcast-reaper: failed to finalize stalled broadcast');
    }
  }
}

export const broadcastReaperJob = new SimpleIntervalJob(
  { minutes: 5, runImmediately: false },
  new Task('broadcast-reaper', () => void reapStalledBroadcasts()),
);
