import { Worker } from 'bullmq';
import { createHmac } from 'node:crypto';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { logger } from '../logger';

// REQ-36: outbound webhook delivery worker. POSTs the form submit payload to
// every configured URL. When `hmacSecret` is set, an `X-Form-Engine-Signature`
// header carries the hex HMAC-SHA256 of the raw body so receivers can verify
// authenticity. Delivery results — success or failure — are written to
// `unified_application_log` so they show up in the admin webhook log.

interface WebhookJobData {
  webhookUrl: string;
  hmacSecret?: string;
  formId: string;
  formSlug: string;
  responseId: string;
  payload: Record<string, unknown>;
  userId?: string | null;
}

export const formWebhookWorker = new Worker<WebhookJobData>(
  'form-webhook-dispatch',
  async (job) => {
    const { webhookUrl, hmacSecret, formId, formSlug, responseId, payload, userId } = job.data;
    const body = JSON.stringify({
      formId,
      formSlug,
      responseId,
      submittedAt: new Date().toISOString(),
      values: payload,
    });
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'user-agent': 'gallium-form-engine/1.0',
      'x-form-engine-form': formSlug,
      'x-form-engine-response': responseId,
    };
    if (hmacSecret) {
      headers['x-form-engine-signature'] = createHmac('sha256', hmacSecret).update(body).digest('hex');
    }

    let status = 0;
    let errorMessage: string | null = null;
    try {
      const res = await fetch(webhookUrl, { method: 'POST', headers, body });
      status = res.status;
      if (!res.ok) {
        errorMessage = `http_${res.status}`;
      }
    } catch (err) {
      errorMessage = err instanceof Error ? err.message : 'fetch_failed';
    }

    await prisma.unified_application_log.create({
      data: {
        userId: userId ?? null,
        module: 'form-engine',
        actionType: errorMessage ? 'webhook_failed' : 'webhook_delivered',
        metadata: {
          webhookUrl,
          formId,
          responseId,
          status,
          attempt: job.attemptsMade + 1,
          error: errorMessage,
        },
        level: errorMessage ? 'warn' : 'info',
      },
    });

    if (errorMessage) {
      throw new Error(`webhook delivery failed: ${errorMessage}`);
    }
    return { status };
  },
  { connection: redis, concurrency: 4 },
);

formWebhookWorker.on('failed', (job, err) => {
  logger.warn({ err, jobId: job?.id }, 'form-webhook-dispatch failed');
});
