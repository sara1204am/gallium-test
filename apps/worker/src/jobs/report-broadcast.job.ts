import { Worker, Queue, QueueEvents } from 'bullmq';
import nodemailer from 'nodemailer';
import { bullmqConnection, redis } from '../redis';
import { logger } from '../logger';
import { hub } from '../ws/hub';
import { prisma } from '../prisma';
import { env } from '../env';
import { sendSignedWebhook } from './delivery';
import { renderDedupKey, claimOrWaitRender, publishRenderResult, releaseRender } from './report-render-dedup';
import type { CanvasState } from '@ga10/shared';

interface BroadcastJobData {
  broadcastId: string;
  recipientId: string;
  templateId: string;
  resolvedData: Record<string, unknown[]>;
  // Localized, render-ready canvas from the producer (labels resolved to the
  // creator's locale). Forwarded to report-generate so the worker renders it
  // instead of the raw DB canvas.
  canvas?: CanvasState;
  delivery: {
    channel?: string;
    email?: string;
    webhookUrl?: string;
    subject?: string;
  };
}

const reportGenerateQueue = new Queue('report-generate', {
  connection: redis,
});
const reportGenerateEvents = new QueueEvents('report-generate', { connection: redis });

const transporter = nodemailer.createTransport({
  host: env.SMTP_HOST,
  port: env.SMTP_PORT,
  secure: false,
  auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
});

export const reportBroadcastWorker = new Worker<BroadcastJobData>(
  'report-broadcast',
  async (job) => {
    const { broadcastId, recipientId, templateId, resolvedData, canvas, delivery } = job.data;

    const recipient = await prisma.broadcastRecipient.findUnique({ where: { id: recipientId } });
    if (!recipient) {
      logger.warn({ recipientId, broadcastId }, 'report-broadcast: recipient not found, skipping');
      return;
    }

    if (recipient.status !== 'pending') {
      logger.info({ recipientId, status: recipient.status }, 'report-broadcast: already processed');
      return;
    }

    let success = false;
    let errorMsg: string | undefined;

    try {
      // Render the report ONCE per identical (canvas + resolvedData) within this
      // broadcast: the first recipient renders + signs, the rest reuse the file.
      const dedupKey = renderDedupKey(broadcastId, 'pdf', canvas, resolvedData);

      const renderFresh = async () => {
        const generatedReport = await prisma.generatedReport.create({
          data: {
            templateId,
            status: 'pending',
            params: resolvedData as never,
            output: 'pdf',
            engine: 'backend',
            requestedBy: `broadcast:${broadcastId}`,
          },
        });

        const generateJob = await reportGenerateQueue.add('generate', {
          generatedReportId: generatedReport.id,
          templateId,
          resolvedData,
          output: 'pdf',
          engine: 'backend',
          userId: `broadcast:${broadcastId}`,
          // Render the localized canvas (labels resolved to the creator's locale)
          // when present; the worker falls back to the DB canvas otherwise.
          canvas,
        });

        await generateJob.waitUntilFinished(reportGenerateEvents, 300000);

        const done = await prisma.generatedReport.findUniqueOrThrow({
          where: { id: generatedReport.id },
        });
        if (done.status !== 'done') {
          throw new Error(done.errorMessage ?? 'Report generation failed');
        }
        return done;
      };

      let completed: Awaited<ReturnType<typeof renderFresh>>;
      const claim = await claimOrWaitRender(dedupKey);
      if (claim.mode === 'reuse') {
        const reused = await prisma.generatedReport.findUnique({ where: { id: claim.result.generatedReportId } });
        if (reused && reused.status === 'done' && reused.filePath) {
          completed = reused;
          logger.info({ broadcastId, recipientId, reusedFrom: reused.id }, 'report-broadcast: reused identical render');
        } else {
          // Cached render went stale — render fresh and republish.
          completed = await renderFresh();
          await publishRenderResult(dedupKey, { generatedReportId: completed.id, filePath: completed.filePath, hash: completed.hash });
        }
      } else {
        try {
          completed = await renderFresh();
          await publishRenderResult(dedupKey, { generatedReportId: completed.id, filePath: completed.filePath, hash: completed.hash });
        } catch (e) {
          await releaseRender(dedupKey); // let a waiting recipient render instead
          throw e;
        }
      }

      // Recipient-facing link — use the public base URL (browser-reachable),
      // NOT NEXT_PUBLIC_APP_URL (which points at host.docker.internal for the
      // worker's own internal calls and won't resolve in the recipient's browser).
      const appUrl = env.REPORT_PUBLIC_URL || env.NEXT_PUBLIC_APP_URL || 'http://localhost:3650';
      // Public, token-based link (works without an app session — the recipient
      // is not the requester). Falls back to the authed id route if no hash.
      const downloadUrl = completed.hash
        ? `${appUrl}/api/reports/download/public/${completed.hash}`
        : `${appUrl}/api/reports/download/${completed.id}`;
      const subject = delivery.subject ?? `Reporte para ${recipient.name}`;

      // Email delivery
      if ((delivery.channel === 'email' || delivery.channel === 'both') && delivery.email) {
        await transporter.sendMail({
          from: env.SMTP_FROM,
          to: delivery.email,
          subject,
          text: `Tu reporte está listo. Descárgalo en: ${downloadUrl}`,
          html: `<p>Hola <strong>${recipient.name}</strong>,</p><p>Tu reporte está listo.</p><p><a href="${downloadUrl}">Descargar reporte</a></p>`,
        });
      }

      // Webhook delivery — HMAC-signed + SSRF-guarded via the shared helper.
      if ((delivery.channel === 'webhook' || delivery.channel === 'both') && delivery.webhookUrl) {
        await sendSignedWebhook(delivery.webhookUrl, {
          event: 'broadcast.report.ready',
          broadcastId,
          recipientId,
          externalId: recipient.externalId,
          reportId: completed.id,
          filePath: completed.filePath,
          hash: completed.hash,
        });
      }

      await prisma.broadcastRecipient.update({
        where: { id: recipientId },
        data: { status: 'sent', generatedId: completed.id, processedAt: new Date() },
      });

      success = true;
      logger.info({ broadcastId, recipientId }, 'report-broadcast: recipient done');
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Unknown error';
      logger.error({ err, broadcastId, recipientId }, 'report-broadcast: recipient failed');

      await prisma.broadcastRecipient.update({
        where: { id: recipientId },
        data: { status: 'failed', errorMessage: errorMsg, processedAt: new Date() },
      }).catch(() => undefined);
    }

    // Update progress counters + Redis pub/sub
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

    hub.emit(`broadcast:${broadcastId}`, 'broadcast:progress', {
      broadcastId,
      recipientId,
      sentCount: updated.sentCount,
      failedCount: updated.failedCount,
      totalCount: updated.totalCount,
      status: success ? 'sent' : 'failed',
    });

    if (isDone) {
      // `done` only if at least one report was delivered; an all-failed batch is `failed`.
      await prisma.broadcasting.update({
        where: { id: broadcastId },
        data: { status: updated.sentCount > 0 ? 'done' : 'failed', completedAt: new Date() },
      });
    }

    // Re-throw so BullMQ marks the job as failed and retries
    if (!success && errorMsg) {
      throw new Error(errorMsg);
    }
  },
  { ...bullmqConnection, concurrency: 3 },
);

reportBroadcastWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id }, 'report-broadcast worker: job failed');
});
