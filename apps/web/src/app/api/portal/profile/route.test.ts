import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const beneficiaryUpdate = vi.fn();
const mockCtx = {
  requestId: 'test-request-id', ip: '127.0.0.1', redis: {}, logger: mockLogger,
  prisma: { beneficiary: { update: (...a: unknown[]) => beneficiaryUpdate(...a) } },
};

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

async function callPatch(body: unknown): Promise<Response> {
  const { PATCH } = await import('./route');
  const req = new NextRequest('http://localhost/api/portal/profile', {
    method: 'PATCH', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PATCH(req, { params: Promise.resolve({}) });
}

describe('PATCH /api/portal/profile', () => {
  beforeEach(() => beneficiaryUpdate.mockReset());

  it('updates the profile scoped by the JWT beneficiaryId', async () => {
    beneficiaryUpdate.mockResolvedValue({ id: BENEF_ID, occupation: 'eng' });
    const res = await callPatch({ occupation: 'eng' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ profile: { id: BENEF_ID, occupation: 'eng' } });
    expect(beneficiaryUpdate).toHaveBeenCalledWith(expect.objectContaining({ where: { id: BENEF_ID } }));
  });

  it('rejects unknown fields (.strict) with 400', async () => {
    const res = await callPatch({ status: 'active' });
    expect(res.status).toBe(400);
    expect(beneficiaryUpdate).not.toHaveBeenCalled();
  });

  it('maps a thrown prisma error to 500', async () => {
    beneficiaryUpdate.mockRejectedValueOnce(new Error('db down'));
    expect((await callPatch({ occupation: 'eng' })).status).toBe(500);
  });
});
