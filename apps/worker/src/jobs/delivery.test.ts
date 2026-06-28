// Tests for the worker's signed-webhook delivery helpers (SSRF guard + HMAC).
// `delivery.ts` exports plain functions (not a Worker), so we test them directly.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { createHmac } from 'node:crypto';

vi.mock('../env', () => ({ env: { JWT_SECRET: 'fallback-secret' } }));

import { isSsrfTarget, sendSignedWebhook, WEBHOOK_SIGNATURE_HEADER } from './delivery';

describe('isSsrfTarget', () => {
  it.each([
    'http://localhost/hook',
    'https://localhost:3000/hook',
    'http://127.0.0.1/x',
    'http://0.0.0.0/x',
    'http://169.254.1.1/x',
    'http://10.0.0.5/x',
    'http://172.16.0.1/x',
    'http://192.168.1.1/x',
    'http://[::1]/x',
    'http://[fc00::1]/x',
  ])('blocks private/loopback target %s', (url) => {
    expect(isSsrfTarget(url)).toBe(true);
  });

  it.each(['https://example.com/hook', 'http://8.8.8.8/x', 'https://api.partner.io/webhooks/abc'])(
    'allows public target %s',
    (url) => {
      expect(isSsrfTarget(url)).toBe(false);
    },
  );
});

describe('sendSignedWebhook', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.WEBHOOK_SIGNING_SECRET;
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('throws on a private-network target before any fetch', async () => {
    await expect(sendSignedWebhook('http://10.0.0.1/x', { a: 1 })).rejects.toThrow(
      'webhook_url_private_network',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('POSTs a signed JSON body (HMAC over the exact bytes, fallback secret)', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, statusText: 'OK' });
    const payload = { event: 'report.ready', id: 42 };
    await sendSignedWebhook('https://example.com/hook', payload);

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit & { headers: Record<string, string> }];
    expect(url).toBe('https://example.com/hook');
    expect(init.method).toBe('POST');

    const body = JSON.stringify(payload);
    expect(init.body).toBe(body);
    const expected = `sha256=${createHmac('sha256', 'fallback-secret').update(body).digest('hex')}`;
    expect(init.headers[WEBHOOK_SIGNATURE_HEADER]).toBe(expected);
  });

  it('signs with WEBHOOK_SIGNING_SECRET when set', async () => {
    process.env.WEBHOOK_SIGNING_SECRET = 'override';
    fetchMock.mockResolvedValue({ ok: true, status: 200, statusText: 'OK' });
    const payload = { x: 1 };
    await sendSignedWebhook('https://example.com/hook', payload);

    const init = fetchMock.mock.calls[0]?.[1] as { headers: Record<string, string> };
    const body = JSON.stringify(payload);
    const expected = `sha256=${createHmac('sha256', 'override').update(body).digest('hex')}`;
    expect(init.headers[WEBHOOK_SIGNATURE_HEADER]).toBe(expected);
  });

  it('throws on a non-2xx response so BullMQ retries', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500, statusText: 'Server Error' });
    await expect(sendSignedWebhook('https://example.com/hook', { a: 1 })).rejects.toThrow(
      /webhook_delivery_failed: 500/,
    );
  });
});
