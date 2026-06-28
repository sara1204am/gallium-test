import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'r', ip: '127.0.0.1', prisma: {}, redis: {}, user: { id: 'user-1' }, logger: mockLogger };

vi.mock('@/server/http/context', () => ({ buildContext: vi.fn(() => mockCtx), extractIp: vi.fn(() => '127.0.0.1') }));
vi.mock('@/server/http/with-auth', () => {
  const claims = { sub: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: ['o1'] };
  // biome-ignore lint/suspicious/noExplicitAny: test passthrough.
  const withAuth = (handler: any) => async (req: any, routeCtx?: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError, ValidationError } = await import('@/server/http/errors');
    const { ZodError } = await import('zod');
    try {
      const params = routeCtx?.params ? await routeCtx.params : {};
      return await handler({ req, ctx: mockCtx, claims, params });
    } catch (e) {
      if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { withAuth };
});

const enforce = vi.fn();
vi.mock('@/server/auth/acl', () => ({ enforce: (...a: unknown[]) => enforce(...a) }));

const listFeCatalogs = vi.fn();
const createFeCatalog = vi.fn();
vi.mock('@/server/services/form-engine/authoring.service', () => ({
  listFeCatalogs: (...a: unknown[]) => listFeCatalogs(...a),
  createFeCatalog: (...a: unknown[]) => createFeCatalog(...a),
}));

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/form-engine/catalogs${qs}`), { params: Promise.resolve({}) });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/form-engine/catalogs', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('GET/POST /api/form-engine/catalogs', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    listFeCatalogs.mockReset();
    createFeCatalog.mockReset();
  });

  it('GET lists catalogs (200)', async () => {
    listFeCatalogs.mockResolvedValue([{ id: 'cat1' }]);
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([{ id: 'cat1' }]);
  });

  it('POST creates a catalog (201)', async () => {
    createFeCatalog.mockResolvedValue({ id: 'cat2', name: 'Countries' });
    const res = await callPost({ name: 'Countries' });
    expect(res.status).toBe(201);
    expect(createFeCatalog).toHaveBeenCalled();
  });

  it('POST rejects an empty name with 400', async () => {
    const res = await callPost({ name: '' });
    expect(res.status).toBe(400);
    expect(createFeCatalog).not.toHaveBeenCalled();
  });

  it('POST returns 403 when Casbin denies author', async () => {
    enforce.mockResolvedValue(false);
    expect((await callPost({ name: 'Countries' })).status).toBe(403);
  });
});
