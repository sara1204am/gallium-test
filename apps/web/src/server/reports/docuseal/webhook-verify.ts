import { createHmac, timingSafeEqual } from 'node:crypto';

// HMAC-SHA256 of the raw request body, compared (timing-safe) against the
// signature header. DocuSeal sends this when a webhook secret is configured;
// the header is accepted both raw-hex and "sha256=<hex>" form.
//
// NOTE: confirm DocuSeal's exact header name/algorithm against their docs
// during integration. Default header consumed by the route: x-docuseal-signature.
export function verifyDocusealSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret: string,
): boolean {
  if (!signatureHeader || !secret) return false;
  const provided = signatureHeader.startsWith('sha256=') ? signatureHeader.slice(7) : signatureHeader;
  const expected = createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
