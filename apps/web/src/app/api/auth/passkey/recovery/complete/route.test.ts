import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'r', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

const checkRecoveryIpRate = vi.fn();
vi.mock('@/server/auth/rate-limit', () => ({
  checkRecoveryIpRate: (...a: unknown[]) => checkRecoveryIpRate(...a),
}));

const completeRecovery = vi.fn();
vi.mock('@/server/services/passkey-recovery.service', () => ({
  completeRecovery: (...a: unknown[]) => completeRecovery(...a),
}));

const writeAudit = vi.fn();
vi.mock('@/server/http/audit', () => ({ writeAudit: (...a: unknown[]) => writeAudit(...a) }));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/auth/passkey/recovery/complete', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req);
}

const goodBody = { token: 'magic-token', password: 'Password123!' };

describe('POST /api/auth/passkey/recovery/complete', () => {
  beforeEach(() => {
    checkRecoveryIpRate.mockReset().mockResolvedValue(undefined);
    writeAudit.mockReset().mockResolvedValue(undefined);
    completeRecovery.mockReset().mockResolvedValue({
      user: { id: 'user-1' },
      revokedPasskeyCount: 2,
      tokens: { access: 'a', refresh: 'r', csrf: 'c' },
    });
  });

  it('completes recovery, issues cookies and audits success (200)', async () => {
    const res = await callPost(goodBody);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ user: { id: 'user-1' }, revokedPasskeyCount: 2 });
    expect(writeAudit).toHaveBeenCalledWith(mockCtx, expect.objectContaining({
      logType: 'passkey.recovery.complete.success',
    }));
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('ga10_token=');
  });

  it('rejects an empty token with 400', async () => {
    const res = await callPost({ token: '', password: 'Password123!' });
    expect(res.status).toBe(400);
    expect(checkRecoveryIpRate).not.toHaveBeenCalled();
  });

  it('audits failure and returns 401 on bad token', async () => {
    const { UnauthorizedError } = await import('@/server/http/errors');
    completeRecovery.mockRejectedValueOnce(new UnauthorizedError('invalid_token'));
    const res = await callPost(goodBody);
    expect(res.status).toBe(401);
    expect(writeAudit).toHaveBeenCalledWith(mockCtx, expect.objectContaining({
      logType: 'passkey.recovery.complete.failure',
    }));
  });

  it('maps an unexpected error to 500', async () => {
    completeRecovery.mockRejectedValueOnce(new Error('boom'));
    expect((await callPost(goodBody)).status).toBe(500);
  });
});
