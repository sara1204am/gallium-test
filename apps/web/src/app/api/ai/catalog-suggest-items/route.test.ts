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
  return { requireAuth, withAuth, assertSyncV2: vi.fn(() => null) };
});

const catalogSuggestItems = vi.fn();
vi.mock('@/server/services/catalog-ai.service', () => ({
  catalogSuggestItems: (...a: unknown[]) => catalogSuggestItems(...a),
}));

const getCatalogService = vi.fn();
const listItemsService = vi.fn();
vi.mock('@/server/services/catalog.service', () => ({
  getCatalogService: (...a: unknown[]) => getCatalogService(...a),
  listItemsService: (...a: unknown[]) => listItemsService(...a),
}));

const validBody = { catalogId: 'cat-1', targetLocales: ['en'], count: 5 };

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/ai/catalog-suggest-items', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('POST /api/ai/catalog-suggest-items', () => {
  beforeEach(() => {
    catalogSuggestItems.mockReset();
    getCatalogService.mockReset().mockResolvedValue({ name: 'Countries', code: 'countries', description: null });
    listItemsService.mockReset().mockResolvedValue([{ id: 'i1', code: 'es', label: 'Spain' }]);
  });

  it('returns suggested items (200)', async () => {
    catalogSuggestItems.mockResolvedValue([{ code: 'fr', label: 'France' }]);
    const res = await callPost(validBody);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ items: [{ code: 'fr', label: 'France' }] });
    expect(catalogSuggestItems).toHaveBeenCalledWith(mockCtx, expect.objectContaining({ catalogName: 'Countries' }));
  });

  it('returns 404 when the parent item is not found', async () => {
    const res = await callPost({ ...validBody, parentItemId: 'missing' });
    expect(res.status).toBe(404);
    expect(catalogSuggestItems).not.toHaveBeenCalled();
  });

  it('rejects an invalid body with 400', async () => {
    const res = await callPost({ targetLocales: ['en'] });
    expect(res.status).toBe(400);
    expect(getCatalogService).not.toHaveBeenCalled();
  });
});
