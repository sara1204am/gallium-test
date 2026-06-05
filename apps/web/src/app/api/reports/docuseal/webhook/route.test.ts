import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createHmac } from 'node:crypto';

const handleWebhook = vi.hoisted(() => vi.fn());
vi.mock('@/server/reports/docuseal/service', () => ({ handleWebhook }));
vi.mock('@/server/env', () => ({ env: { DOCUSEAL_WEBHOOK_SECRET: 'sek' } }));

import { POST } from './route';

// DocuSeal-style header: `<timestamp>.<signature>` signed over `<timestamp>.<body>`.
// Uses a current timestamp so it falls inside the route's 5-minute tolerance.
const sign = (body: string) => {
  const ts = Math.floor(Date.now() / 1000);
  return `${ts}.${createHmac('sha256', 'sek').update(`${ts}.${body}`, 'utf8').digest('hex')}`;
};
const req = (body: string, sig: string | null) =>
  new Request('http://x/api/reports/docuseal/webhook', {
    method: 'POST',
    headers: sig ? { 'x-docuseal-signature': sig } : {},
    body,
  });

beforeEach(() => vi.clearAllMocks());

describe('POST /api/reports/docuseal/webhook', () => {
  it('401s on a missing/invalid signature without calling the service', async () => {
    const body = JSON.stringify({ event_type: 'submission.completed', data: { id: 1 } });
    const res = await POST(req(body, 'bad'));
    expect(res.status).toBe(401);
    expect(handleWebhook).not.toHaveBeenCalled();
  });

  it('200s and delegates to the service on a valid signature', async () => {
    const body = JSON.stringify({ event_type: 'submission.completed', data: { id: 1 } });
    const res = await POST(req(body, sign(body)));
    expect(res.status).toBe(200);
    expect(handleWebhook).toHaveBeenCalledWith(JSON.parse(body));
  });

  it('400s on a malformed JSON body (after passing HMAC)', async () => {
    const body = '{not json';
    const res = await POST(req(body, sign(body)));
    expect(res.status).toBe(400);
    expect(handleWebhook).not.toHaveBeenCalled();
  });
});
