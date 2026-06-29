import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'r', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

const checkPortalSignupRate = vi.fn();
vi.mock('@/server/auth/rate-limit', () => ({
  checkPortalSignupRate: (...a: unknown[]) => checkPortalSignupRate(...a),
}));

const signup = vi.fn();
vi.mock('@/server/services/portal-auth.service', () => ({ signup: (...a: unknown[]) => signup(...a) }));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/portal/signup', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req);
}

const goodBody = {
  firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com',
  username: 'ada_l', password: 'Password123!', dataConsent: true,
};

describe('POST /api/portal/signup', () => {
  beforeEach(() => {
    checkPortalSignupRate.mockReset().mockResolvedValue(undefined);
    signup.mockReset().mockResolvedValue({ beneficiaryId: 'b-1', email: 'ada@example.com' });
  });

  it('registers a beneficiary (201)', async () => {
    const res = await callPost(goodBody);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ beneficiaryId: 'b-1', email: 'ada@example.com' });
  });

  it('rejects a body missing dataConsent with 400', async () => {
    const { dataConsent, ...noConsent } = goodBody;
    const res = await callPost(noConsent);
    expect(res.status).toBe(400);
    expect(checkPortalSignupRate).not.toHaveBeenCalled();
  });

  it('maps a service ConflictError (email/username taken) to 409', async () => {
    const { ConflictError } = await import('@/server/http/errors');
    signup.mockRejectedValueOnce(new ConflictError('username_taken'));
    expect((await callPost(goodBody)).status).toBe(409);
  });

  it('maps an unexpected error to 500', async () => {
    signup.mockRejectedValueOnce(new Error('boom'));
    expect((await callPost(goodBody)).status).toBe(500);
  });
});
