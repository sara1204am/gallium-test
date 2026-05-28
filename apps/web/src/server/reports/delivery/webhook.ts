import { createHmac } from 'node:crypto';
import { ForbiddenError } from '@/server/http/errors';

// Anti-SSRF: block private network ranges and link-local (same as datasource-resolver.ts)
const BLOCKED_PATTERNS = [
  /^https?:\/\/localhost/i,
  /^https?:\/\/127\./,
  /^https?:\/\/169\.254\./,
  /^https?:\/\/10\./,
  /^https?:\/\/172\.(1[6-9]|2\d|3[0-1])\./,
  /^https?:\/\/192\.168\./,
];

function validateWebhookUrl(url: string): void {
  if (BLOCKED_PATTERNS.some((p) => p.test(url))) {
    throw new ForbiddenError('webhook_url_private_network');
  }
}

export interface ReportWebhookPayload {
  reportId: string;
  filePath: string;
  params: Record<string, unknown>;
  hash: string;
  templateName: string;
  recipientExternalId?: string;
}

export async function sendReportWebhook(url: string, payload: ReportWebhookPayload): Promise<void> {
  validateWebhookUrl(url);

  const body = JSON.stringify(payload);
  const secret = process.env.WEBHOOK_SIGNING_SECRET ?? 'default-unsigned';
  const signature = createHmac('sha256', secret).update(body).digest('hex');

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Ga10-Signature': `sha256=${signature}`,
    },
    body,
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) {
    throw new Error(`Webhook delivery failed: ${res.status} ${res.statusText}`);
  }
}
