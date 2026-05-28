import { reportBroadcastQueue } from '@/server/queues/report-broadcast.queue';
import { prisma } from '@/server/prisma';
import { redis } from '@/server/redis';

export async function startBroadcast(broadcastId: string): Promise<void> {
  await prisma.broadcasting.update({
    where: { id: broadcastId },
    data: { status: 'running', startedAt: new Date() },
  });

  const broadcasting = await prisma.broadcasting.findUniqueOrThrow({
    where: { id: broadcastId },
    include: { recipients: { where: { status: 'pending' } } },
  });

  for (const recipient of broadcasting.recipients) {
    // Build per-datasource resolvedData: shared params + recipient overrides as a single-row slice
    const sharedParams = broadcasting.sharedParams as Record<string, Record<string, unknown>>;
    const extra: Record<string, unknown> = {
      ...(recipient.extraParams as Record<string, unknown> ?? {}),
      externalId: recipient.externalId,
    };
    const resolvedData: Record<string, unknown[]> = {};
    for (const [dsId, dsParams] of Object.entries(sharedParams)) {
      resolvedData[dsId] = [{ ...dsParams, ...extra }];
    }
    if (Object.keys(resolvedData).length === 0) {
      resolvedData['__params'] = [extra];
    }

    await reportBroadcastQueue.add('generate-for-recipient', {
      broadcastId,
      recipientId: recipient.id,
      templateId: broadcasting.templateId,
      resolvedData,
      delivery: {
        ...(broadcasting.delivery as object),
        email: recipient.email,
      },
    });
  }
}

export async function updateBroadcastProgress(
  broadcastId: string,
  recipientId: string,
  success: boolean,
): Promise<void> {
  const field = success ? 'sentCount' : 'failedCount';
  const updated = await prisma.broadcasting.update({
    where: { id: broadcastId },
    data: { [field]: { increment: 1 } },
  });

  const isDone = updated.sentCount + updated.failedCount >= updated.totalCount;

  await redis.publish(
    `broadcast:${broadcastId}`,
    JSON.stringify({
      broadcastId,
      recipientId,
      sentCount: updated.sentCount,
      failedCount: updated.failedCount,
      totalCount: updated.totalCount,
      status: success ? 'sent' : 'failed',
    }),
  );

  if (isDone) {
    await prisma.broadcasting.update({
      where: { id: broadcastId },
      data: { status: 'done', completedAt: new Date() },
    });
  }
}
