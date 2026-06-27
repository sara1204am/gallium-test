import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// ── harness mocks (mirrors app/api/**/route.test.ts) ──────────────────────────
const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

// withAuth passthrough mapping thrown typed errors like the real wrapper, and
// forwarding the resolved route params (the [id] handlers read params.id).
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

const getBeneficiaryService = vi.fn();
const updateBeneficiaryService = vi.fn();
const deleteBeneficiaryService = vi.fn();
vi.mock('@/server/services/beneficiary.service', () => ({
  getBeneficiaryService: (...a: unknown[]) => getBeneficiaryService(...a),
  updateBeneficiaryService: (...a: unknown[]) => updateBeneficiaryService(...a),
  deleteBeneficiaryService: (...a: unknown[]) => deleteBeneficiaryService(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const params = Promise.resolve({ id: ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/beneficiaries/${ID}`), { params });
}
async function callPut(body: unknown): Promise<Response> {
  const { PUT } = await import('./route');
  const req = new NextRequest(`http://localhost/api/beneficiaries/${ID}`, {
    method: 'PUT', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PUT(req, { params });
}
async function callDelete(): Promise<Response> {
  const { DELETE } = await import('./route');
  return DELETE(new NextRequest(`http://localhost/api/beneficiaries/${ID}`, { method: 'DELETE' }), { params });
}

describe('GET/PUT/DELETE /api/beneficiaries/[id]', () => {
  beforeEach(() => {
    getBeneficiaryService.mockReset();
    updateBeneficiaryService.mockReset();
    deleteBeneficiaryService.mockReset();
  });

  it('GET returns the beneficiary (200) scoped by id', async () => {
    getBeneficiaryService.mockResolvedValue({ id: ID, firstName: 'Ada' });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: ID, firstName: 'Ada' });
    expect(getBeneficiaryService).toHaveBeenCalledWith(mockCtx, ID, { includeDeleted: false });
  });

  it('GET maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    getBeneficiaryService.mockRejectedValue(new NotFoundError('beneficiary'));
    expect((await callGet()).status).toBe(404);
  });

  it('PUT updates and returns 200', async () => {
    updateBeneficiaryService.mockResolvedValue({ id: ID, firstName: 'Grace' });
    const res = await callPut({ firstName: 'Grace' });
    expect(res.status).toBe(200);
    expect(updateBeneficiaryService).toHaveBeenCalledWith(mockCtx, ID, { firstName: 'Grace' });
  });

  it('PUT rejects unknown fields (.strict) with 400', async () => {
    const res = await callPut({ role: 'admin' });
    expect(res.status).toBe(400);
    expect(updateBeneficiaryService).not.toHaveBeenCalled();
  });

  it('DELETE soft-deletes and returns ok', async () => {
    deleteBeneficiaryService.mockResolvedValue(undefined);
    const res = await callDelete();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(deleteBeneficiaryService).toHaveBeenCalledWith(mockCtx, ID);
  });

  it('DELETE maps a service ForbiddenError to 403 (office-scope / ACL denial)', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    deleteBeneficiaryService.mockRejectedValue(new ForbiddenError('forbidden'));
    expect((await callDelete()).status).toBe(403);
  });
});
