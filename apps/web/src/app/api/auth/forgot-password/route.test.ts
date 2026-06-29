import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'r', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

const checkForgotPasswordRate = vi.fn();
vi.mock('@/server/auth/rate-limit', () => ({
  checkForgotPasswordRate: (...a: unknown[]) => checkForgotPasswordRate(...a),
}));

const requestPasswordReset = vi.fn();
vi.mock('@/server/services/password-reset.service', () => ({
  requestPasswordReset: (...a: unknown[]) => requestPasswordReset(...a),
}));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/auth/forgot-password', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req);
}

describe('POST /api/auth/forgot-password', () => {
  beforeEach(() => {
    checkForgotPasswordRate.mockReset().mockResolvedValue(undefined);
    requestPasswordReset.mockReset().mockResolvedValue(undefined);
  });

  it('always returns 200 (enumeration-safe)', async () => {
    const res = await callPost({ email: 'a@example.com' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(requestPasswordReset).toHaveBeenCalled();
  });

  it('rejects an invalid email with 400', async () => {
    const res = await callPost({ email: 'nope' });
    expect(res.status).toBe(400);
    expect(checkForgotPasswordRate).not.toHaveBeenCalled();
  });

  it('maps a RateLimitError to 429', async () => {
    const { RateLimitError } = await import('@/server/http/errors');
    checkForgotPasswordRate.mockRejectedValueOnce(new RateLimitError(3600));
    expect((await callPost({ email: 'a@example.com' })).status).toBe(429);
    expect(requestPasswordReset).not.toHaveBeenCalled();
  });

  it('maps an unexpected error to 500', async () => {
    requestPasswordReset.mockRejectedValueOnce(new Error('boom'));
    expect((await callPost({ email: 'a@example.com' })).status).toBe(500);
  });
});
