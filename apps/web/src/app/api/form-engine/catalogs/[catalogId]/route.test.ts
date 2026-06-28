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

vi.mock('@/server/auth/acl', () => ({ enforce: vi.fn().mockResolvedValue(true) }));

const getFeCatalog = vi.fn();
const updateFeCatalog = vi.fn();
const deleteFeCatalog = vi.fn();
vi.mock('@/server/services/form-engine/authoring.service', () => ({
  getFeCatalog: (...a: unknown[]) => getFeCatalog(...a),
  updateFeCatalog: (...a: unknown[]) => updateFeCatalog(...a),
  deleteFeCatalog: (...a: unknown[]) => deleteFeCatalog(...a),
}));

const CATALOG_ID = 'cat-1';
const params = Promise.resolve({ catalogId: CATALOG_ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/form-engine/catalogs/${CATALOG_ID}`), { params });
}
async function callPut(body: unknown): Promise<Response> {
  const { PUT } = await import('./route');
  const req = new NextRequest(`http://localhost/api/form-engine/catalogs/${CATALOG_ID}`, {
    method: 'PUT', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PUT(req, { params });
}
async function callDelete(): Promise<Response> {
  const { DELETE } = await import('./route');
  return DELETE(new NextRequest(`http://localhost/api/form-engine/catalogs/${CATALOG_ID}`, { method: 'DELETE' }), { params });
}

describe('GET/PUT/DELETE /api/form-engine/catalogs/[catalogId]', () => {
  beforeEach(() => {
    getFeCatalog.mockReset();
    updateFeCatalog.mockReset();
    deleteFeCatalog.mockReset();
  });

  it('GET returns the catalog (200) by id', async () => {
    getFeCatalog.mockResolvedValue({ id: CATALOG_ID, name: 'Countries' });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: CATALOG_ID, name: 'Countries' });
    expect(getFeCatalog).toHaveBeenCalledWith(mockCtx, CATALOG_ID);
  });

  it('GET maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    getFeCatalog.mockRejectedValue(new NotFoundError('catalog_not_found'));
    expect((await callGet()).status).toBe(404);
  });

  it('PUT updates and returns 200 with parsed input', async () => {
    updateFeCatalog.mockResolvedValue({ id: CATALOG_ID, name: 'Renamed' });
    const res = await callPut({ name: 'Renamed' });
    expect(res.status).toBe(200);
    expect(updateFeCatalog).toHaveBeenCalledWith(mockCtx, CATALOG_ID, { name: 'Renamed' });
  });

  it('PUT rejects unknown fields (.strict) with 400', async () => {
    const res = await callPut({ bogus: true });
    expect(res.status).toBe(400);
    expect(updateFeCatalog).not.toHaveBeenCalled();
  });

  it('PUT maps a service ConflictError to 409', async () => {
    const { ConflictError } = await import('@/server/http/errors');
    updateFeCatalog.mockRejectedValue(new ConflictError('name_taken'));
    expect((await callPut({ name: 'Dup' })).status).toBe(409);
  });

  it('DELETE removes the catalog and returns ok', async () => {
    deleteFeCatalog.mockResolvedValue(undefined);
    const res = await callDelete();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(deleteFeCatalog).toHaveBeenCalledWith(mockCtx, CATALOG_ID);
  });

  it('DELETE maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    deleteFeCatalog.mockRejectedValue(new NotFoundError('catalog_not_found'));
    expect((await callDelete()).status).toBe(404);
  });
});
