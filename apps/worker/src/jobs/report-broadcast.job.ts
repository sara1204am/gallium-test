import { Worker, Queue, QueueEvents } from 'bullmq';
import nodemailer from 'nodemailer';
import { bullmqConnection, redis } from '../redis';
import { logger } from '../logger';
import { hub } from '../ws/hub';
import { prisma } from '../prisma';
import { env } from '../env';

interface BroadcastJobData {
  broadcastId: string;
  recipientId: string;
  templateId: string;
  resolvedData: Record<string, unknown[]>;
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

// Anti-SSRF for webhook delivery
const BLOCKED_PATTERNS = [
  /^https?:\/\/localhost/i,
  /^https?:\/\/127\./,
  /^https?:\/\/169\.254\./,
  /^https?:\/\/10\./,
  /^https?:\/\/172\.(1[6-9]|2\d|3[0-1])\./,
  /^https?:\/\/192\.168\./,
];

function isSsrfTarget(url: string): boolean {
  return BLOCKED_PATTERNS.some((p) => p.test(url));
}

export const reportBroadcastWorker = new Worker<BroadcastJobData>(
  'report-broadcast',
  async (job) => {
    const { broadcastId, recipientId, templateId, resolvedData, delivery } = job.data;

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
      });

      await generateJob.waitUntilFinished(reportGenerateEvents, 300000);

      const completed = await prisma.generatedReport.findUniqueOrThrow({
        where: { id: generatedReport.id },
      });

      if (completed.status !== 'done') {
        throw new Error(completed.errorMessage ?? 'Report generation failed');
      }

      const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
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

      // Webhook delivery
      if ((delivery.channel === 'webhook' || delivery.channel === 'both') && delivery.webhookUrl) {
        if (isSsrfTarget(delivery.webhookUrl)) {
          throw new Error('Webhook URL targets a private network (SSRF blocked)');
        }
        const body = JSON.stringify({
          broadcastId,
          recipientId,
          externalId: recipient.externalId,
          reportId: completed.id,
          filePath: completed.filePath,
          hash: completed.hash,
        });
        await fetch(delivery.webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body,
          signal: AbortSignal.timeout(10000),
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
      await prisma.broadcasting.update({
        where: { id: broadcastId },
        data: { status: 'done', completedAt: new Date() },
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
