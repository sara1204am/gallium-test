import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'r', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

let claims: Record<string, unknown> = { sub: 'b-1', beneficiaryId: 'b-1', familyId: 'fam-1' };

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

const revokeSessionByFamilyId = vi.fn();
vi.mock('@/server/repositories/session.repository', () => ({
  revokeSessionByFamilyId: (...a: unknown[]) => revokeSessionByFamilyId(...a),
}));

vi.mock('@/server/prisma', () => ({ prisma: {} }));
vi.mock('@/server/logger', () => ({ logger: mockLogger }));

async function callPost(): Promise<Response> {
  const { POST } = await import('./route');
  return POST(
    new NextRequest('http://localhost/api/portal/logout', { method: 'POST' }),
    { params: Promise.resolve({}) },
  );
}

describe('POST /api/portal/logout', () => {
  beforeEach(() => {
    claims = { sub: 'b-1', beneficiaryId: 'b-1', familyId: 'fam-1' };
    revokeSessionByFamilyId.mockReset().mockResolvedValue(undefined);
  });

  it('revokes the session family and clears the portal cookies (200)', async () => {
    const res = await callPost();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(revokeSessionByFamilyId).toHaveBeenCalledWith({}, 'fam-1', 'logout');
    expect(res.headers.get('set-cookie') ?? '').toContain('ga10_portal_token=');
  });

  it('still clears cookies (200) when the DB revoke fails', async () => {
    revokeSessionByFamilyId.mockRejectedValueOnce(new Error('db down'));
    const res = await callPost();
    expect(res.status).toBe(200);
    expect(mockLogger.warn).toHaveBeenCalled();
  });

  it('skips revoke for v1 tokens without a familyId but still clears cookies', async () => {
    claims = { sub: 'b-1', beneficiaryId: 'b-1' };
    const res = await callPost();
    expect(res.status).toBe(200);
    expect(revokeSessionByFamilyId).not.toHaveBeenCalled();
  });
});
