import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// ── harness mocks (mirrors app/api/**/route.test.ts) ──────────────────────────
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

const getCatalogService = vi.fn();
const updateCatalogService = vi.fn();
const deleteCatalogService = vi.fn();
vi.mock('@/server/services/catalog.service', () => ({
  getCatalogService: (...a: unknown[]) => getCatalogService(...a),
  updateCatalogService: (...a: unknown[]) => updateCatalogService(...a),
  deleteCatalogService: (...a: unknown[]) => deleteCatalogService(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const params = Promise.resolve({ id: ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/catalogs/${ID}`), { params });
}
async function callPut(body: unknown): Promise<Response> {
  const { PUT } = await import('./route');
  const req = new NextRequest(`http://localhost/api/catalogs/${ID}`, {
    method: 'PUT', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PUT(req, { params });
}
async function callDelete(): Promise<Response> {
  const { DELETE } = await import('./route');
  return DELETE(new NextRequest(`http://localhost/api/catalogs/${ID}`, { method: 'DELETE' }), { params });
}

describe('GET/PUT/DELETE /api/catalogs/[id]', () => {
  beforeEach(() => {
    getCatalogService.mockReset();
    updateCatalogService.mockReset();
    deleteCatalogService.mockReset();
  });

  it('GET returns the catalog (200)', async () => {
    getCatalogService.mockResolvedValue({ id: ID, code: 'country' });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(getCatalogService).toHaveBeenCalledWith(mockCtx, ID);
  });

  it('GET maps a NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    getCatalogService.mockRejectedValue(new NotFoundError('catalog'));
    expect((await callGet()).status).toBe(404);
  });

  it('PUT updates and returns 200', async () => {
    updateCatalogService.mockResolvedValue({ id: ID, name: 'Países' });
    const res = await callPut({ name: 'Países' });
    expect(res.status).toBe(200);
    expect(updateCatalogService).toHaveBeenCalledWith(mockCtx, ID, { name: 'Países' });
  });

  it('PUT rejects unknown fields (.strict) with 400', async () => {
    const res = await callPut({ code: 'changed' });
    expect(res.status).toBe(400);
    expect(updateCatalogService).not.toHaveBeenCalled();
  });

  it('DELETE removes the catalog and returns ok', async () => {
    deleteCatalogService.mockResolvedValue(undefined);
    const res = await callDelete();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(deleteCatalogService).toHaveBeenCalledWith(mockCtx, ID);
  });

  it('DELETE maps a ConflictError to 409', async () => {
    const { ConflictError } = await import('@/server/http/errors');
    deleteCatalogService.mockRejectedValue(new ConflictError('has_children'));
    expect((await callDelete()).status).toBe(409);
  });
});
