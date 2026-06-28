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

const bulkCatalogItemsService = vi.fn();
vi.mock('@/server/services/catalog.service', () => ({
  bulkCatalogItemsService: (...a: unknown[]) => bulkCatalogItemsService(...a),
}));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/catalogs/bulk', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

const goodBody = { catalogId: 'cat-1', itemIds: ['i1', 'i2'], action: 'activate' as const };

describe('POST /api/catalogs/bulk', () => {
  beforeEach(() => bulkCatalogItemsService.mockReset());

  it('runs the bulk action and reports the summary (200)', async () => {
    bulkCatalogItemsService.mockResolvedValue([{ ok: true }, { ok: false }]);
    const res = await callPost(goodBody);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ results: [{ ok: true }, { ok: false }], total: 2, succeeded: 1 });
    expect(bulkCatalogItemsService).toHaveBeenCalledWith(mockCtx, expect.objectContaining({
      action: 'activate', itemIds: ['i1', 'i2'], catalogId: 'cat-1',
    }));
  });

  it('rejects an invalid action with 400 (never runs)', async () => {
    const res = await callPost({ ...goodBody, action: 'explode' });
    expect(res.status).toBe(400);
    expect(bulkCatalogItemsService).not.toHaveBeenCalled();
  });

  it('rejects an empty itemIds array with 400 (never runs)', async () => {
    const res = await callPost({ ...goodBody, itemIds: [] });
    expect(res.status).toBe(400);
    expect(bulkCatalogItemsService).not.toHaveBeenCalled();
  });

  it('maps a service ForbiddenError to 403', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    bulkCatalogItemsService.mockRejectedValueOnce(new ForbiddenError('forbidden'));
    expect((await callPost(goodBody)).status).toBe(403);
  });
});
