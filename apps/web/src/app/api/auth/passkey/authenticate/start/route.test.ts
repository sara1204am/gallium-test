import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'r', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

const checkLoginRate = vi.fn();
vi.mock('@/server/auth/rate-limit', () => ({
  checkLoginRate: (...a: unknown[]) => checkLoginRate(...a),
}));

const startAuthenticationForEmail = vi.fn();
vi.mock('@/server/services/passkey.service', () => ({
  startAuthenticationForEmail: (...a: unknown[]) => startAuthenticationForEmail(...a),
}));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/auth/passkey/authenticate/start', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req);
}

describe('POST /api/auth/passkey/authenticate/start', () => {
  beforeEach(() => {
    checkLoginRate.mockReset().mockResolvedValue(undefined);
    startAuthenticationForEmail.mockReset().mockResolvedValue({ challenge: 'xyz' });
  });

  it('returns the WebAuthn options (200)', async () => {
    const res = await callPost({ email: 'a@example.com' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ options: { challenge: 'xyz' } });
  });

  it('rejects an invalid email with 400 and never rate-limits', async () => {
    const res = await callPost({ email: 'nope' });
    expect(res.status).toBe(400);
    expect(checkLoginRate).not.toHaveBeenCalled();
  });

  it('maps a RateLimitError to 429', async () => {
    const { RateLimitError } = await import('@/server/http/errors');
    checkLoginRate.mockRejectedValueOnce(new RateLimitError(3600));
    expect((await callPost({ email: 'a@example.com' })).status).toBe(429);
    expect(startAuthenticationForEmail).not.toHaveBeenCalled();
  });

  it('maps an unexpected error to 500', async () => {
    startAuthenticationForEmail.mockRejectedValueOnce(new Error('boom'));
    expect((await callPost({ email: 'a@example.com' })).status).toBe(500);
  });
});
