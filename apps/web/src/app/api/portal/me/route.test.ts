import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

const BENEF_ID = 'benef-1111';
const claims = { sub: BENEF_ID, beneficiaryId: BENEF_ID, email: 'b@example.com', otpVerifiedAt: 123 };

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

const getOwnBeneficiary = vi.fn();
vi.mock('@/server/services/portal.service', () => ({
  getOwnBeneficiary: (...a: unknown[]) => getOwnBeneficiary(...a),
}));

const findFirst = vi.fn();
vi.mock('@/server/prisma', () => ({
  prisma: { beneficiary: { findFirst: (...a: unknown[]) => findFirst(...a) } },
}));

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest('http://localhost/api/portal/me'), { params: Promise.resolve({}) });
}

describe('GET /api/portal/me', () => {
  beforeEach(() => {
    getOwnBeneficiary.mockReset().mockResolvedValue({ id: BENEF_ID, firstName: 'Ada' });
    findFirst.mockReset().mockResolvedValue({ phone: '+1', preferredLanguage: 'en', emailVerified: true });
  });

  it('returns the merged profile scoped by beneficiaryId', async () => {
    const res = await callGet();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.me).toMatchObject({ id: BENEF_ID, firstName: 'Ada', phone: '+1', emailVerified: true });
    expect(body.otpVerified).toBe(true);
    expect(getOwnBeneficiary).toHaveBeenCalledWith(mockCtx, claims);
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: BENEF_ID, softDelete: false } }));
  });

  it('maps a thrown service error to its status', async () => {
    const { UnauthorizedError } = await import('@/server/http/errors');
    getOwnBeneficiary.mockRejectedValueOnce(new UnauthorizedError('portal_account_missing'));
    expect((await callGet()).status).toBe(401);
  });
});
