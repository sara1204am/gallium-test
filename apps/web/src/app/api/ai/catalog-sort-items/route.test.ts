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

const catalogSortItems = vi.fn();
vi.mock('@/server/services/catalog-ai.service', () => ({
  catalogSortItems: (...a: unknown[]) => catalogSortItems(...a),
}));

const getCatalogService = vi.fn();
const listItemsService = vi.fn();
vi.mock('@/server/services/catalog.service', () => ({
  getCatalogService: (...a: unknown[]) => getCatalogService(...a),
  listItemsService: (...a: unknown[]) => listItemsService(...a),
}));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/ai/catalog-sort-items', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('POST /api/ai/catalog-sort-items', () => {
  beforeEach(() => {
    catalogSortItems.mockReset();
    getCatalogService.mockReset().mockResolvedValue({ name: 'Countries', code: 'countries', description: null });
    listItemsService.mockReset().mockResolvedValue([{ id: 'i1', code: 'es', label: 'Spain' }]);
  });

  it('returns the ordered ids (200)', async () => {
    catalogSortItems.mockResolvedValue(['i1']);
    const res = await callPost({ catalogId: 'cat-1', hint: 'alphabetical' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ orderedIds: ['i1'] });
    expect(catalogSortItems).toHaveBeenCalledWith(mockCtx, expect.objectContaining({ catalogName: 'Countries' }));
  });

  it('rejects an invalid body with 400', async () => {
    const res = await callPost({ hint: 'x' });
    expect(res.status).toBe(400);
    expect(getCatalogService).not.toHaveBeenCalled();
  });

  it('maps a service error to 500', async () => {
    getCatalogService.mockRejectedValue(new Error('boom'));
    const res = await callPost({ catalogId: 'cat-1' });
    expect(res.status).toBe(500);
  });
});
