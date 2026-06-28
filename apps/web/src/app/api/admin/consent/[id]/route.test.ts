import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

// ── harness mocks (mirrors app/api/**/route.test.ts) ──────────────────────────
const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger } as unknown as RequestContext;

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

const getAgreementService = vi.fn();
const setAgreementActiveService = vi.fn();
vi.mock('@/server/services/consent.service', () => ({
  getAgreementService: (...a: unknown[]) => getAgreementService(...a),
  setAgreementActiveService: (...a: unknown[]) => setAgreementActiveService(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const params = Promise.resolve({ id: ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/admin/consent/${ID}`), { params });
}
async function callPut(body: unknown): Promise<Response> {
  const { PUT } = await import('./route');
  const req = new NextRequest(`http://localhost/api/admin/consent/${ID}`, {
    method: 'PUT', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PUT(req, { params });
}

describe('GET/PUT /api/admin/consent/[id]', () => {
  beforeEach(() => {
    getAgreementService.mockReset();
    setAgreementActiveService.mockReset();
  });

  it('GET returns the agreement (200) scoped by id', async () => {
    getAgreementService.mockResolvedValue({ id: ID, versionId: 'v1' });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: ID, versionId: 'v1' });
    expect(getAgreementService).toHaveBeenCalledWith(mockCtx, ID);
  });

  it('GET maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    getAgreementService.mockRejectedValueOnce(new NotFoundError('agreement'));
    expect((await callGet()).status).toBe(404);
  });

  it('PUT toggles active and returns 200', async () => {
    setAgreementActiveService.mockResolvedValue({ id: ID, isActive: true });
    const res = await callPut({ isActive: true });
    expect(res.status).toBe(200);
    expect(setAgreementActiveService).toHaveBeenCalledWith(mockCtx, ID, true);
  });

  it('PUT rejects an invalid body with 400', async () => {
    const res = await callPut({ isActive: 'yes', extra: 1 });
    expect(res.status).toBe(400);
    expect(setAgreementActiveService).not.toHaveBeenCalled();
  });

  it('PUT maps a thrown service error to its status (409)', async () => {
    const { ConflictError } = await import('@/server/http/errors');
    setAgreementActiveService.mockRejectedValueOnce(new ConflictError('already_active'));
    expect((await callPut({ isActive: true })).status).toBe(409);
  });
});
