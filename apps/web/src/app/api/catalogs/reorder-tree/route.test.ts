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
  // biome-ignore lint/suspicious/noExplicitAny: test harness passthrough.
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

const reorderCatalogTreeService = vi.fn();
vi.mock('@/server/services/catalog.service', () => ({
  reorderCatalogTreeService: (...a: unknown[]) => reorderCatalogTreeService(...a),
}));

async function callPatch(body: unknown): Promise<Response> {
  const { PATCH } = await import('./route');
  const req = new NextRequest('http://localhost/api/catalogs/reorder-tree', {
    method: 'PATCH', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PATCH(req, { params: Promise.resolve({}) });
}

const goodBody = { nodes: [{ id: 'cat-1', parentCatalogId: null, sortOrder: 0 }] };

describe('PATCH /api/catalogs/reorder-tree', () => {
  beforeEach(() => reorderCatalogTreeService.mockReset());

  it('reorders the tree and reports the updated count (200)', async () => {
    reorderCatalogTreeService.mockResolvedValue(1);
    const res = await callPatch(goodBody);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ updated: 1 });
    expect(reorderCatalogTreeService).toHaveBeenCalledWith(mockCtx, goodBody.nodes);
  });

  it('rejects an empty nodes array with 400 (never reorders)', async () => {
    const res = await callPatch({ nodes: [] });
    expect(res.status).toBe(400);
    expect(reorderCatalogTreeService).not.toHaveBeenCalled();
  });

  it('returns 400 on a non-JSON body', async () => {
    const { PATCH } = await import('./route');
    const req = new NextRequest('http://localhost/api/catalogs/reorder-tree', {
      method: 'PATCH', body: 'nope', headers: { 'content-type': 'application/json' },
    });
    expect((await PATCH(req, { params: Promise.resolve({}) })).status).toBe(400);
    expect(reorderCatalogTreeService).not.toHaveBeenCalled();
  });
});
