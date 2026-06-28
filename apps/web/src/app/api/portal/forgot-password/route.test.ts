import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'r', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

const checkPortalForgotPasswordRate = vi.fn();
vi.mock('@/server/auth/rate-limit', () => ({
  checkPortalForgotPasswordRate: (...a: unknown[]) => checkPortalForgotPasswordRate(...a),
}));

const forgotPassword = vi.fn();
vi.mock('@/server/services/portal-auth.service', () => ({
  forgotPassword: (...a: unknown[]) => forgotPassword(...a),
}));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/portal/forgot-password', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req);
}

describe('POST /api/portal/forgot-password', () => {
  beforeEach(() => {
    checkPortalForgotPasswordRate.mockReset().mockResolvedValue(undefined);
    forgotPassword.mockReset().mockResolvedValue(undefined);
  });

  it('always returns 200 (enumeration-safe)', async () => {
    const res = await callPost({ email: 'a@example.com' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(forgotPassword).toHaveBeenCalled();
  });

  it('rejects an invalid email with 400', async () => {
    const res = await callPost({ email: 'nope' });
    expect(res.status).toBe(400);
    expect(checkPortalForgotPasswordRate).not.toHaveBeenCalled();
  });

  it('maps a RateLimitError to 429', async () => {
    const { RateLimitError } = await import('@/server/http/errors');
    checkPortalForgotPasswordRate.mockRejectedValueOnce(new RateLimitError(3600));
    expect((await callPost({ email: 'a@example.com' })).status).toBe(429);
    expect(forgotPassword).not.toHaveBeenCalled();
  });

  it('maps an unexpected error to 500', async () => {
    forgotPassword.mockRejectedValueOnce(new Error('boom'));
    expect((await callPost({ email: 'a@example.com' })).status).toBe(500);
  });
});
