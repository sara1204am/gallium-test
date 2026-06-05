import { createHmac, timingSafeEqual } from 'node:crypto';

// 5-minute tolerance window for the webhook timestamp (replay protection).
const TOLERANCE_SEC = 300;

// Verifies a DocuSeal webhook signature. DocuSeal signs each delivery with
// HMAC-SHA256 and sends it in the `X-Docuseal-Signature` header formatted as
// `<timestamp>.<signature>` (timestamp in UNIX seconds). The signed payload is
// `<timestamp>.<rawBody>` — the EXACT bytes received, not a re-serialized JSON.
// The secret is the `whsec_...` value from the webhook's Security → HMAC tab.
// Stale deliveries (outside the 5-minute window) are rejected.
// Docs: https://www.docuseal.com/resources/use-webhooks
//
// `nowSec` is injectable for deterministic tests; defaults to the current time.
export function verifyDocusealSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret: string,
  nowSec: number = Date.now() / 1000,
): boolean {
  if (!signatureHeader || !secret) return false;

  const [timestamp, signature] = signatureHeader.split('.', 2);
  if (!timestamp || !signature) return false;

  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowSec - ts) > TOLERANCE_SEC) return false;

  const expected = createHmac('sha256', secret).update(`${timestamp}.${rawBody}`, 'utf8').digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(signature, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
