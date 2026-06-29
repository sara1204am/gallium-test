import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'r', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

const BENEF_ID = 'benef-1111';
const claims = { sub: BENEF_ID, beneficiaryId: BENEF_ID, email: 'b@example.com' };

vi.mock('@/server/http/with-portal-auth', () => {
  // biome-ignore lint/suspicious/noExplicitAny: test harness passthrough.
  const withPortalAuth = (handler: any) => async (req: any, routeCtx?: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError, ValidationError } = await import('@/server/http/errors');
    const { ZodError } = await import('zod');
    try {
      const params = routeCtx?.params ? await routeCtx.params : {};
      return await handler({ req, ctx: mockCtx, claims, params });
    } catch (e) {
      if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { withPortalAuth };
});

const checkPortalChangePasswordRate = vi.fn();
vi.mock('@/server/auth/rate-limit', () => ({
  checkPortalChangePasswordRate: (...a: unknown[]) => checkPortalChangePasswordRate(...a),
}));

const changePassword = vi.fn();
vi.mock('@/server/services/portal-auth.service', () => ({
  changePassword: (...a: unknown[]) => changePassword(...a),
}));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/portal/change-password', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

const goodBody = { currentPassword: 'old', newPassword: 'Password123!', confirmPassword: 'Password123!' };

describe('POST /api/portal/change-password', () => {
  beforeEach(() => {
    checkPortalChangePasswordRate.mockReset().mockResolvedValue(undefined);
    changePassword.mockReset().mockResolvedValue({ access: 'a', csrf: 'c' });
  });

  it('changes the password scoped to the JWT beneficiaryId and re-issues cookies (200)', async () => {
    const res = await callPost(goodBody);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(changePassword).toHaveBeenCalledWith(
      mockCtx, BENEF_ID, 'old', 'Password123!', expect.any(Object),
    );
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('ga10_portal_token=');
    expect(setCookie).toContain('ga10_portal_csrf=');
  });

  it('rejects mismatched passwords with 400', async () => {
    const res = await callPost({ ...goodBody, confirmPassword: 'Different123!' });
    expect(res.status).toBe(400);
    expect(checkPortalChangePasswordRate).not.toHaveBeenCalled();
  });

  it('maps a service UnauthorizedError (wrong current password) to 401', async () => {
    const { UnauthorizedError } = await import('@/server/http/errors');
    changePassword.mockRejectedValueOnce(new UnauthorizedError('wrong_password'));
    expect((await callPost(goodBody)).status).toBe(401);
  });
});
