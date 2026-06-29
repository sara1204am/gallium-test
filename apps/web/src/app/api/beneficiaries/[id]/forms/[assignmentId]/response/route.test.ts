import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

vi.mock('@/server/http/with-auth', () => {
  const requireAuth = vi.fn().mockResolvedValue({
    sub: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: ['office-1'],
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

const enforce = vi.fn();
vi.mock('@/server/auth/acl', () => ({ enforce: (...a: unknown[]) => enforce(...a) }));

const submitBeneficiaryFormResponse = vi.fn();
vi.mock('@/server/services/beneficiary-form-response.service', () => ({
  submitBeneficiaryFormResponse: (...a: unknown[]) => submitBeneficiaryFormResponse(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const AID = '22222222-2222-2222-2222-222222222222';
const params = Promise.resolve({ id: ID, assignmentId: AID });

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/beneficiaries/${ID}/forms/${AID}/response`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params });
}

describe('POST /api/beneficiaries/[id]/forms/[assignmentId]/response', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    submitBeneficiaryFormResponse.mockReset().mockResolvedValue({ id: 'resp-1' });
  });

  it('stores the response and returns 201', async () => {
    const res = await callPost({ values: { q1: 'a' } });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: 'resp-1' });
    expect(submitBeneficiaryFormResponse).toHaveBeenCalledWith(mockCtx, ID, AID, { q1: 'a' });
  });

  it('rejects an unknown field (.strict) with 400', async () => {
    const res = await callPost({ values: {}, extra: 1 });
    expect(res.status).toBe(400);
    expect(submitBeneficiaryFormResponse).not.toHaveBeenCalled();
  });

  it('returns 403 when ACL denies', async () => {
    enforce.mockResolvedValue(false);
    const res = await callPost({ values: {} });
    expect(res.status).toBe(403);
    expect(submitBeneficiaryFormResponse).not.toHaveBeenCalled();
  });

  it('maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    submitBeneficiaryFormResponse.mockRejectedValue(new NotFoundError('assignment'));
    expect((await callPost({ values: {} })).status).toBe(404);
  });
});
