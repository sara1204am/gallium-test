import { describe, it, expect } from 'vitest';
import { createHmac } from 'node:crypto';
import { verifyDocusealSignature } from './webhook-verify';

const SECRET = 'whsec_topsecret';
const BODY = JSON.stringify({ event_type: 'submission.completed', data: { id: 1 } });
const NOW = 1_700_000_000; // fixed "current time" in seconds

// Builds a DocuSeal-style `<timestamp>.<signature>` header.
const header = (ts: number, body: string) =>
  `${ts}.${createHmac('sha256', SECRET).update(`${ts}.${body}`, 'utf8').digest('hex')}`;

describe('verifyDocusealSignature', () => {
  it('accepts a correct timestamp.signature header', () => {
    expect(verifyDocusealSignature(BODY, header(NOW, BODY), SECRET, NOW)).toBe(true);
  });
  it('accepts a delivery within the 5-minute tolerance', () => {
    expect(verifyDocusealSignature(BODY, header(NOW - 299, BODY), SECRET, NOW)).toBe(true);
  });
  it('rejects a stale delivery (older than 5 minutes)', () => {
    expect(verifyDocusealSignature(BODY, header(NOW - 301, BODY), SECRET, NOW)).toBe(false);
  });
  it('rejects a wrong signature', () => {
    expect(verifyDocusealSignature(BODY, `${NOW}.deadbeef`, SECRET, NOW)).toBe(false);
  });
  it('rejects a tampered body', () => {
    expect(verifyDocusealSignature(BODY + 'x', header(NOW, BODY), SECRET, NOW)).toBe(false);
  });
  it('rejects a malformed header without a dot separator', () => {
    expect(verifyDocusealSignature(BODY, 'no-dot-here', SECRET, NOW)).toBe(false);
  });
  it('rejects when header or secret is missing', () => {
    expect(verifyDocusealSignature(BODY, null, SECRET, NOW)).toBe(false);
    expect(verifyDocusealSignature(BODY, header(NOW, BODY), '', NOW)).toBe(false);
  });
});
