import { describe, it, expect } from 'vitest';
import { createHmac } from 'node:crypto';
import { verifyDocusealSignature } from './webhook-verify';

const SECRET = 'topsecret';
const BODY = JSON.stringify({ event_type: 'submission.completed', data: { id: 1 } });
const sig = createHmac('sha256', SECRET).update(BODY, 'utf8').digest('hex');

describe('verifyDocusealSignature', () => {
  it('accepts a correct hex signature', () => {
    expect(verifyDocusealSignature(BODY, sig, SECRET)).toBe(true);
  });
  it('accepts a "sha256=" prefixed signature', () => {
    expect(verifyDocusealSignature(BODY, `sha256=${sig}`, SECRET)).toBe(true);
  });
  it('rejects a wrong signature', () => {
    expect(verifyDocusealSignature(BODY, 'deadbeef', SECRET)).toBe(false);
  });
  it('rejects when header or secret is missing', () => {
    expect(verifyDocusealSignature(BODY, null, SECRET)).toBe(false);
    expect(verifyDocusealSignature(BODY, sig, '')).toBe(false);
  });
  it('rejects when the body is tampered', () => {
    expect(verifyDocusealSignature(BODY + 'x', sig, SECRET)).toBe(false);
  });
});
