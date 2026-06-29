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

const cloneCatalogService = vi.fn();
vi.mock('@/server/services/catalog.service', () => ({
  cloneCatalogService: (...a: unknown[]) => cloneCatalogService(...a),
}));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/catalogs/clone', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

const goodBody = { catalogId: 'cat-1', newCode: 'countries-copy' };

describe('POST /api/catalogs/clone', () => {
  beforeEach(() => cloneCatalogService.mockReset());

  it('clones a catalog (201)', async () => {
    cloneCatalogService.mockResolvedValue({ id: 'cat-2' });
    const res = await callPost(goodBody);
    expect(res.status).toBe(201);
    expect(cloneCatalogService).toHaveBeenCalledWith(mockCtx, {
      catalogId: 'cat-1', newCode: 'countries-copy', newName: undefined,
    });
  });

  it('rejects an invalid newCode with 400 (never clones)', async () => {
    const res = await callPost({ ...goodBody, newCode: 'Has Spaces' });
    expect(res.status).toBe(400);
    expect(cloneCatalogService).not.toHaveBeenCalled();
  });

  it('maps a service ConflictError to 409', async () => {
    const { ConflictError } = await import('@/server/http/errors');
    cloneCatalogService.mockRejectedValueOnce(new ConflictError('dup_code'));
    expect((await callPost(goodBody)).status).toBe(409);
  });
});
