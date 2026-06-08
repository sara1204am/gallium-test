import { reportBroadcastQueue } from '@/server/queues/report-broadcast.queue';
import { prisma } from '@/server/prisma';
import { redis } from '@/server/redis';
import { resolveTemplateData } from '@/server/reports/resolve-template-data';
import { translateCanvasLabels, type CanvasState, type Datasource } from '@ga10/shared';

/**
 * Kick off a broadcast: resolve per-recipient data and enqueue one delivery job
 * each. When `messages` is provided (the creator's i18n catalog, resolved by the
 * caller via next-intl — option (c)), authored labels that are translation keys
 * are resolved ONCE here against that locale and the localized canvas is carried
 * in the job so every recipient's PDF/email shows translated labels.
 */
export async function startBroadcast(
  broadcastId: string,
  messages?: Record<string, unknown>,
): Promise<void> {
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
    select: { datasources: true, canvasJson: true },
  });
  const datasources = (template?.datasources as unknown as Datasource[]) ?? [];
  const sharedParams = broadcasting.sharedParams as Record<string, Record<string, unknown>>;

  // Localize the template canvas once (same layout for every recipient — only the
  // data differs). A nullish catalog leaves the canvas untouched.
  const rawCanvas = template?.canvasJson as unknown as CanvasState | undefined;
  const canvas = rawCanvas ? translateCanvasLabels(rawCanvas, messages) : undefined;

  let enqueued = 0;
  for (const recipient of broadcasting.recipients) {
    try {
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
        canvas,
        delivery: {
          ...(broadcasting.delivery as object),
          email: recipient.email,
        },
      });
      enqueued++;
    } catch (err) {
      // A single recipient that fails to resolve/enqueue must NOT strand the whole
      // broadcast at "running · 0 sent" (resolveTemplateData can throw on a bad
      // datasource/RLS). Mark this recipient failed and record progress so the
      // batch still advances and finalizes on the remaining recipients.
      const message = err instanceof Error ? err.message : 'resolve_failed';
      await prisma.broadcastRecipient
        .update({ where: { id: recipient.id }, data: { status: 'failed', errorMessage: message, processedAt: new Date() } })
        .catch(() => undefined);
      await updateBroadcastProgress(broadcastId, recipient.id, false);
    }
  }

  // If not one recipient could be enqueued, no worker will ever run for this
  // broadcast — finalize it here so it can't hang in "running" forever. Every
  // recipient failed to resolve, so the batch as a whole is `failed`, not `done`.
  if (enqueued === 0) {
    await prisma.broadcasting
      .update({ where: { id: broadcastId }, data: { status: 'failed', completedAt: new Date() } })
      .catch(() => undefined);
  }
}

/**
 * Re-run only the `failed` recipients of a finished broadcast: reset them to
 * `pending`, clear their error, decrement the failed counter, and kick off the
 * batch again (startBroadcast only enqueues `pending` recipients). Returns the
 * number of recipients re-queued (0 if there were none).
 */
export async function retryFailedBroadcast(
  broadcastId: string,
  messages?: Record<string, unknown>,
): Promise<number> {
  const failed = await prisma.broadcastRecipient.count({
    where: { broadcastingId: broadcastId, status: 'failed' },
  });
  if (failed === 0) return 0;

  await prisma.$transaction([
    prisma.broadcastRecipient.updateMany({
      where: { broadcastingId: broadcastId, status: 'failed' },
      data: { status: 'pending', errorMessage: null, processedAt: null },
    }),
    prisma.broadcasting.update({
      where: { id: broadcastId },
      data: { failedCount: { decrement: failed }, status: 'pending', completedAt: null },
    }),
  ]);

  await startBroadcast(broadcastId, messages);
  return failed;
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
    // `done` only if at least one report was delivered; an all-failed batch is `failed`.
    await prisma.broadcasting.update({
      where: { id: broadcastId },
      data: { status: updated.sentCount > 0 ? 'done' : 'failed', completedAt: new Date() },
    });
  }
}
