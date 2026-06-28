import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'r', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

const checkPortalResetPasswordRate = vi.fn();
vi.mock('@/server/auth/rate-limit', () => ({
  checkPortalResetPasswordRate: (...a: unknown[]) => checkPortalResetPasswordRate(...a),
}));

const resetPassword = vi.fn();
vi.mock('@/server/services/portal-auth.service', () => ({
  resetPassword: (...a: unknown[]) => resetPassword(...a),
}));

const TOKEN = 'a'.repeat(20);
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/portal/reset-password', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req);
}

const goodBody = { token: TOKEN, newPassword: 'Password123!', confirmPassword: 'Password123!' };

describe('POST /api/portal/reset-password', () => {
  beforeEach(() => {
    checkPortalResetPasswordRate.mockReset().mockResolvedValue(undefined);
    resetPassword.mockReset().mockResolvedValue(undefined);
  });

  it('applies the reset (200)', async () => {
    const res = await callPost(goodBody);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(resetPassword).toHaveBeenCalledWith(mockCtx, TOKEN, 'Password123!');
  });

  it('rejects mismatched passwords with 400', async () => {
    const res = await callPost({ ...goodBody, confirmPassword: 'Different123!' });
    expect(res.status).toBe(400);
    expect(checkPortalResetPasswordRate).not.toHaveBeenCalled();
  });

  it('maps a service UnauthorizedError (bad token) to 401', async () => {
    const { UnauthorizedError } = await import('@/server/http/errors');
    resetPassword.mockRejectedValueOnce(new UnauthorizedError('invalid_token'));
    expect((await callPost(goodBody)).status).toBe(401);
  });

  it('maps an unexpected error to 500', async () => {
    resetPassword.mockRejectedValueOnce(new Error('boom'));
    expect((await callPost(goodBody)).status).toBe(500);
  });
});
