import { SimpleIntervalJob, Task } from 'toad-scheduler';
import { prisma } from '../prisma';
import { logger } from '../logger';

async function archiveExpiredItems(): Promise<void> {
  try {
    const expired = await prisma.library.findMany({
      where: {
        softDelete: false,
        status: 'published',
        expiresAt: { lt: new Date() },
      },
      select: { id: true, name: true },
    });

    if (expired.length === 0) return;

    await prisma.library.updateMany({
      where: { id: { in: expired.map((r) => r.id) } },
      data: { status: 'archived', updatedAt: Date.now() / 1000 },
    });

    logger.info({ count: expired.length }, 'library: archived expired items');
  } catch (err) {
    logger.error({ err }, 'library-expiry: failed to archive expired items');
  }
}

export const libraryExpiryJob = new SimpleIntervalJob(
  { hours: 1, runImmediately: false },
  new Task('library-expiry', () => void archiveExpiredItems()),
);
