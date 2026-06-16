import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// ── harness mocks (mirrors app/api/**/route.test.ts) ──────────────────────────
const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = {
  requestId: 'test-request-id',
  ip: '127.0.0.1',
  prisma: {},
  redis: {},
  logger: mockLogger,
  user: undefined as { id: string; email: string; roles: string[]; officeIds: string[] } | undefined,
};

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

// withAuth passthrough that injects claims and maps thrown errors like the real
// wrapper (CSRF + session checks are the real wrapper's job, tested elsewhere).
vi.mock('@/server/http/with-auth', () => {
  const requireAuth = vi.fn().mockResolvedValue({
    sub: 'user-1',
    email: 'staff@example.com',
    roles: ['admin'],
    officeIds: ['office-1'],
  });
  // biome-ignore lint/suspicious/noExplicitAny: test harness passthrough mirroring the wrapper's generic signature.
  const withAuth = (handler: any) => async (req: any, routeCtx?: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError, ValidationError } = await import('@/server/http/errors');
    const { ZodError } = await import('zod');
    try {
      const claims = await requireAuth(req);
      const params = routeCtx?.params ? await routeCtx.params : {};
      return await handler({ req, ctx: mockCtx, claims, params });
    } catch (e) {
      if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { requireAuth, withAuth };
});

const checkReauthRate = vi.fn();
const recordReauthFailure = vi.fn();
const resetReauthFailures = vi.fn();
vi.mock('@/server/auth/rate-limit', () => ({
  checkReauthRate: (...a: unknown[]) => checkReauthRate(...a),
  recordReauthFailure: (...a: unknown[]) => recordReauthFailure(...a),
  resetReauthFailures: (...a: unknown[]) => resetReauthFailures(...a),
}));

const verifyReauth = vi.fn();
vi.mock('@/server/services/reauth.service', () => ({
  verifyReauth: (...a: unknown[]) => verifyReauth(...a),
}));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/auth/reauth', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('POST /api/auth/reauth', () => {
  beforeEach(() => {
    checkReauthRate.mockReset().mockResolvedValue(undefined);
    recordReauthFailure.mockReset().mockResolvedValue(undefined);
    resetReauthFailures.mockReset().mockResolvedValue(undefined);
    verifyReauth.mockReset();
  });

  it('verifies a correct password and clears the reauth lockout', async () => {
    verifyReauth.mockResolvedValue({ verified: true });
    const res = await callPost({ method: 'password', password: 'correct horse' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ verified: true });
    expect(resetReauthFailures).toHaveBeenCalledWith('user-1');
    expect(recordReauthFailure).not.toHaveBeenCalled();
  });

  it('records a failure against the DEDICATED reauth bucket on a wrong password', async () => {
    const { UnauthorizedError } = await import('@/server/http/errors');
    verifyReauth.mockRejectedValue(new UnauthorizedError('verification_failed'));
    const res = await callPost({ method: 'password', password: 'nope' });
    expect(res.status).toBe(401);
    // Dedicated bucket keyed by userId — NOT the login bucket.
    expect(recordReauthFailure).toHaveBeenCalledWith('user-1');
    expect(resetReauthFailures).not.toHaveBeenCalled();
  });

  it('verifies a passkey assertion', async () => {
    verifyReauth.mockResolvedValue({ verified: true });
    const res = await callPost({ method: 'passkey', response: { id: 'cred-1' } });
    expect(res.status).toBe(200);
    expect(verifyReauth).toHaveBeenCalledWith(
      mockCtx,
      'user-1',
      expect.objectContaining({ method: 'passkey' }),
    );
  });

  it('short-circuits with 429 when already locked out (does not verify)', async () => {
    const { RateLimitError } = await import('@/server/http/errors');
    checkReauthRate.mockRejectedValue(new RateLimitError(3600));
    const res = await callPost({ method: 'password', password: 'x' });
    expect(res.status).toBe(429);
    expect(verifyReauth).not.toHaveBeenCalled();
    expect(recordReauthFailure).not.toHaveBeenCalled();
  });

  it('rejects an invalid body with 400 and never touches the bucket', async () => {
    const res = await callPost({ method: 'totp', code: '123456' });
    expect(res.status).toBe(400);
    expect(verifyReauth).not.toHaveBeenCalled();
    expect(recordReauthFailure).not.toHaveBeenCalled();
  });
});
