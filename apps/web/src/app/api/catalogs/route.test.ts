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

const listCatalogsService = vi.fn();
const createCatalogService = vi.fn();
vi.mock('@/server/services/catalog.service', () => ({
  listCatalogsService: (...a: unknown[]) => listCatalogsService(...a),
  createCatalogService: (...a: unknown[]) => createCatalogService(...a),
}));

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest('http://localhost/api/catalogs'), { params: Promise.resolve({}) });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/catalogs', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('GET/POST /api/catalogs', () => {
  beforeEach(() => {
    listCatalogsService.mockReset();
    createCatalogService.mockReset();
  });

  it('GET lists catalogs (200)', async () => {
    listCatalogsService.mockResolvedValue([{ id: 'cat-1' }]);
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(listCatalogsService).toHaveBeenCalledWith(mockCtx);
  });

  it('POST creates a catalog (201)', async () => {
    createCatalogService.mockResolvedValue({ id: 'cat-1' });
    const res = await callPost({ code: 'countries' });
    expect(res.status).toBe(201);
    expect(createCatalogService).toHaveBeenCalledWith(mockCtx, expect.objectContaining({ code: 'countries' }));
  });

  it('POST rejects an invalid code with 400 (never creates)', async () => {
    const res = await callPost({ code: 'Has Spaces' });
    expect(res.status).toBe(400);
    expect(createCatalogService).not.toHaveBeenCalled();
  });

  it('POST rejects an unknown field (.strict) with 400', async () => {
    const res = await callPost({ code: 'ok', bogus: 1 });
    expect(res.status).toBe(400);
    expect(createCatalogService).not.toHaveBeenCalled();
  });

  it('POST maps a service ConflictError to 409', async () => {
    const { ConflictError } = await import('@/server/http/errors');
    createCatalogService.mockRejectedValueOnce(new ConflictError('dup_code'));
    expect((await callPost({ code: 'dup' })).status).toBe(409);
  });
});
