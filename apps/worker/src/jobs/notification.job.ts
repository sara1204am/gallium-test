import { Worker } from 'bullmq';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { hub } from '../ws/hub';
import { logger } from '../logger';

interface NotificationJobData {
  userId: string;
  title: string;
  body: string;
  type?: number;
  priority?: number;
  link?: string;
}

export const notificationWorker = new Worker<NotificationJobData>(
  'notification',
  async (job) => {
    const { userId, title, body, type = 1, priority, link } = job.data;

    const row = await prisma.notification.create({
      data: { userId, title, body, type, link: link ?? null },
      select: { id: true, createdAt: true },
    });

    hub.emit(`user:${userId}`, 'notification:new', {
      id: row.id,
      title,
      body,
      level: type === 4 ? 'error' : type === 3 ? 'warning' : type === 2 ? 'success' : 'info',
      ...(priority !== undefined ? { priority } : {}),
    });

    logger.info({ jobId: job.id, userId, notificationId: row.id }, 'notification: delivered');
  },
  { connection: redis, concurrency: 5 },
);

notificationWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id }, 'notification job failed');
});
