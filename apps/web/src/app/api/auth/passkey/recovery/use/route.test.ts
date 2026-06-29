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

const redeemRecoveryCode = vi.fn();
vi.mock('@/server/services/passkey-recovery.service', () => ({
  redeemRecoveryCode: (...a: unknown[]) => redeemRecoveryCode(...a),
}));

const writeAudit = vi.fn();
vi.mock('@/server/http/audit', () => ({ writeAudit: (...a: unknown[]) => writeAudit(...a) }));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/auth/passkey/recovery/use', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req);
}

const goodBody = { email: 'a@example.com', code: 'ABCD1234EFGH5678', password: 'Password123!' };

describe('POST /api/auth/passkey/recovery/use', () => {
  beforeEach(() => {
    checkRecoveryIpRate.mockReset().mockResolvedValue(undefined);
    writeAudit.mockReset().mockResolvedValue(undefined);
    redeemRecoveryCode.mockReset().mockResolvedValue({
      user: { id: 'user-1' },
      tokens: { access: 'a', refresh: 'r', csrf: 'c' },
    });
  });

  it('redeems the code, issues cookies and audits success (200)', async () => {
    const res = await callPost(goodBody);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ user: { id: 'user-1' } });
    expect(writeAudit).toHaveBeenCalledWith(mockCtx, expect.objectContaining({
      logType: 'passkey.recovery.use.success',
    }));
    expect(res.headers.get('set-cookie') ?? '').toContain('ga10_token=');
  });

  it('rejects a malformed code with 400', async () => {
    const res = await callPost({ ...goodBody, code: 'not-valid' });
    expect(res.status).toBe(400);
    expect(checkRecoveryIpRate).not.toHaveBeenCalled();
  });

  it('audits failure and returns 401 on a bad code', async () => {
    const { UnauthorizedError } = await import('@/server/http/errors');
    redeemRecoveryCode.mockRejectedValueOnce(new UnauthorizedError('invalid_code'));
    const res = await callPost(goodBody);
    expect(res.status).toBe(401);
    expect(writeAudit).toHaveBeenCalledWith(mockCtx, expect.objectContaining({
      logType: 'passkey.recovery.use.failure',
    }));
  });

  it('maps an unexpected error to 500', async () => {
    redeemRecoveryCode.mockRejectedValueOnce(new Error('boom'));
    expect((await callPost(goodBody)).status).toBe(500);
  });
});
