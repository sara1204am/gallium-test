import { createHmac } from 'node:crypto';
import { env } from '../env';

// Single source of webhook delivery for the worker's report jobs (finding P1-4).
// Both the subscription job and the broadcast job route their webhook deliveries
// through here so every outbound webhook is HMAC-signed and SSRF-guarded — the
// broadcast job previously sent an UNSIGNED `fetch`, and the subscription job had
// no webhook branch at all. The web-side `delivery/webhook.ts` lives in a
// different package the worker cannot import; this is the worker's equivalent.

// Anti-SSRF: block loopback, link-local and RFC1918 private ranges so a webhook
// URL cannot be pointed at internal infrastructure. Mirrors the host classes the
// datasource resolver blocks; webhook URLs are http(s) literals (no DNS-rebind
// surface here because we POST once with no redirect following).
const BLOCKED_PATTERNS = [
  /^https?:\/\/localhost(?::\d+)?(?:[/?#]|$)/i,
  /^https?:\/\/127\./,
  /^https?:\/\/0\.0\.0\.0/,
  /^https?:\/\/169\.254\./,
  /^https?:\/\/10\./,
  /^https?:\/\/172\.(1[6-9]|2\d|3[0-1])\./,
  /^https?:\/\/192\.168\./,
  /^https?:\/\/\[::1\]/i,
  /^https?:\/\/\[(?:fc|fd)[0-9a-f]{2}:/i,
];

export function isSsrfTarget(url: string): boolean {
  return BLOCKED_PATTERNS.some((p) => p.test(url));
}

/** Header carrying the hex HMAC-SHA256 of the raw JSON body, `sha256=<hex>`. */
export const WEBHOOK_SIGNATURE_HEADER = 'X-Ga10-Signature';

/**
 * POST `payload` to `url` as JSON, signed with an HMAC-SHA256 over the exact body
 * bytes (recipients verify with the shared `WEBHOOK_SIGNING_SECRET`). Throws on a
 * private-network target or a non-2xx response so BullMQ can retry.
 */
export async function sendSignedWebhook(url: string, payload: Record<string, unknown>): Promise<void> {
  if (isSsrfTarget(url)) {
    throw new Error('webhook_url_private_network');
  }

  const body = JSON.stringify(payload);
  const secret = process.env.WEBHOOK_SIGNING_SECRET ?? env.JWT_SECRET;
  const signature = createHmac('sha256', secret).update(body).digest('hex');

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      [WEBHOOK_SIGNATURE_HEADER]: `sha256=${signature}`,
    },
    body,
    redirect: 'manual',
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) {
    throw new Error(`webhook_delivery_failed: ${res.status} ${res.statusText}`);
  }
}
