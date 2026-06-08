// PUSH-003 — push-fanout consumer (worker side).
//
// Consumes the `push-fanout` queue (enqueued by apps/web's push-fanout.queue.ts
// when an alert is created). For each userId in the resolved audience it sends a
// Web Push notification to every active browser endpoint owned by that user and
// reconciles the subscription health columns:
//   - success      → lastSuccessAt = now(), failureCount = 0
//   - 404/410 Gone → revokedAt = now()  (endpoint permanently dead)
//   - other error  → lastFailureAt = now(), failureCount++  (transient)
//
// The worker cannot import apps/web's server code (no path alias + it binds the
// web prisma singleton), so the send loop mirrors push.service.ts here against
// the worker's own prisma + web-push client. The logic is intentionally kept in
// lockstep with push.service.ts (the AC source of truth for delivery semantics).
import { Worker } from 'bullmq';
import webpush from 'web-push';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { logger } from '../logger';

interface PushFanoutJobData {
  alertId: string;
  audience: string[];
}

interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
}

let vapidConfigured = false;
function ensureVapid(): boolean {
  if (vapidConfigured) return true;
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return false;
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT ?? 'mailto:ops@gallium.example.com',
    publicKey,
    privateKey,
  );
  vapidConfigured = true;
  return true;
}

function statusCodeOf(e: unknown): number | undefined {
  if (typeof e === 'object' && e !== null && 'statusCode' in e) {
    const code = (e as { statusCode?: unknown }).statusCode;
    if (typeof code === 'number') return code;
  }
  return undefined;
}

async function sendPushToUser(userId: string, payload: PushPayload): Promise<void> {
  const subs = await prisma.push_subscription.findMany({
    where: { userId, revokedAt: null },
    orderBy: { createdAt: 'desc' },
  });
  const body = JSON.stringify(payload);
  for (const sub of subs) {
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        body,
        { TTL: 3600 },
      );
      await prisma.push_subscription.update({
        where: { id: sub.id },
        data: { lastSuccessAt: new Date(), failureCount: 0 },
      });
    } catch (e: unknown) {
      const code = statusCodeOf(e);
      if (code === 404 || code === 410) {
        await prisma.push_subscription.update({
          where: { id: sub.id },
          data: { revokedAt: new Date() },
        });
      } else {
        await prisma.push_subscription.update({
          where: { id: sub.id },
          data: { lastFailureAt: new Date(), failureCount: { increment: 1 } },
        });
      }
    }
  }
}

export const pushFanoutWorker = new Worker<PushFanoutJobData>(
  'push-fanout',
  async (job) => {
    const { alertId, audience } = job.data;
    if (!ensureVapid()) {
      logger.warn({ jobId: job.id, alertId }, 'push-fanout: VAPID not configured, skipping');
      return;
    }
    const alert = await prisma.alert.findUnique({
      where: { id: alertId },
      select: { id: true, title: true, content: true },
    });
    if (!alert) {
      logger.warn({ jobId: job.id, alertId }, 'push-fanout: alert not found');
      return;
    }
    const payload: PushPayload = {
      title: alert.title,
      body: alert.content,
      url: `/notifications/${alertId}`,
      tag: `alert-${alertId}`,
    };
    for (const userId of audience) {
      await sendPushToUser(userId, payload);
    }
    logger.info(
      { jobId: job.id, alertId, recipients: audience.length },
      'push-fanout: delivered',
    );
  },
  { connection: redis, concurrency: 4 },
);

pushFanoutWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id }, 'push-fanout job failed');
});
