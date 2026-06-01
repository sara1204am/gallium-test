import { reportBroadcastQueue } from '@/server/queues/report-broadcast.queue';
import { prisma } from '@/server/prisma';
import { redis } from '@/server/redis';
import { resolveTemplateData } from '@/server/reports/resolve-template-data';
import type { Datasource } from '@ga10/shared';

export async function startBroadcast(broadcastId: string): Promise<void> {
  await prisma.broadcasting.update({
    where: { id: broadcastId },
    data: { status: 'running', startedAt: new Date() },
  });

  const broadcasting = await prisma.broadcasting.findUniqueOrThrow({
    where: { id: broadcastId },
    include: { recipients: { where: { status: 'pending' } } },
  });

  const template = await prisma.reportTemplate.findUnique({
    where: { id: broadcasting.templateId },
    select: { datasources: true },
  });
  const datasources = (template?.datasources as unknown as Datasource[]) ?? [];
  const sharedParams = broadcasting.sharedParams as Record<string, Record<string, unknown>>;

  for (const recipient of broadcasting.recipients) {
    // Per-recipient ParamsMap: shared params + this recipient's binding value.
    const binding: Record<string, unknown> = {
      ...(recipient.extraParams as Record<string, unknown> ?? {}),
      externalId: recipient.externalId,
    };
    const params: Record<string, Record<string, unknown>> = {};
    for (const ds of datasources) params[ds.id] = { ...(sharedParams[ds.id] ?? {}), ...binding };

    // Resolve REAL rows (not param echoes) with row-level security scoped to the
    // broadcast creator. Same resolver the on-demand/subscription paths use.
    const resolvedData = await resolveTemplateData(datasources, params, broadcasting.requestedBy);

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
