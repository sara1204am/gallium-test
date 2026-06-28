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

const verifyMagicLinkToken = vi.fn();
vi.mock('@/server/services/passkey-recovery.service', () => ({
  verifyMagicLinkToken: (...a: unknown[]) => verifyMagicLinkToken(...a),
}));

const TOKEN = 'magic-token-123';
const params = Promise.resolve({ token: TOKEN });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(
    new NextRequest(`http://localhost/api/auth/passkey/recovery/verify/${TOKEN}`),
    { params },
  );
}

describe('GET /api/auth/passkey/recovery/verify/[token]', () => {
  beforeEach(() => {
    checkRecoveryIpRate.mockReset().mockResolvedValue(undefined);
    verifyMagicLinkToken.mockReset().mockResolvedValue({
      email: 'a@example.com', firstName: 'Ada', roles: ['admin'],
    });
  });

  it('returns only the greeting fields (200)', async () => {
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ email: 'a@example.com', firstName: 'Ada' });
    expect(verifyMagicLinkToken).toHaveBeenCalledWith(mockCtx, TOKEN);
  });

  it('maps a service UnauthorizedError (expired token) to 401', async () => {
    const { UnauthorizedError } = await import('@/server/http/errors');
    verifyMagicLinkToken.mockRejectedValueOnce(new UnauthorizedError('token_expired'));
    expect((await callGet()).status).toBe(401);
  });

  it('maps an unexpected error to 500', async () => {
    verifyMagicLinkToken.mockRejectedValueOnce(new Error('boom'));
    expect((await callGet()).status).toBe(500);
  });
});
