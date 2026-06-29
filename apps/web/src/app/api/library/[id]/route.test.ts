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

const getItem = vi.fn();
const updateItemService = vi.fn();
const deleteItemService = vi.fn();
vi.mock('@/server/services/library.service', () => ({
  getItem: (...a: unknown[]) => getItem(...a),
  updateItemService: (...a: unknown[]) => updateItemService(...a),
  deleteItemService: (...a: unknown[]) => deleteItemService(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const params = Promise.resolve({ id: ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/library/${ID}`), { params });
}
async function callPut(body: unknown): Promise<Response> {
  const { PUT } = await import('./route');
  const req = new NextRequest(`http://localhost/api/library/${ID}`, {
    method: 'PUT', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PUT(req, { params });
}
async function callDelete(): Promise<Response> {
  const { DELETE } = await import('./route');
  return DELETE(new NextRequest(`http://localhost/api/library/${ID}`, { method: 'DELETE' }), { params });
}

describe('GET/PUT/DELETE /api/library/[id]', () => {
  beforeEach(() => {
    getItem.mockReset();
    updateItemService.mockReset();
    deleteItemService.mockReset();
  });

  it('GET returns the item (200)', async () => {
    getItem.mockResolvedValue({ id: ID, name: 'Doc' });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: ID, name: 'Doc' });
    expect(getItem).toHaveBeenCalledWith(mockCtx, ['admin'], ID);
  });

  it('GET maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    getItem.mockRejectedValueOnce(new NotFoundError('library_not_found'));
    expect((await callGet()).status).toBe(404);
  });

  it('PUT updates and returns 200', async () => {
    updateItemService.mockResolvedValue({ id: ID, name: 'New' });
    const res = await callPut({ name: 'New' });
    expect(res.status).toBe(200);
    expect(updateItemService).toHaveBeenCalledWith(mockCtx, ['admin'], ID, { name: 'New' });
  });

  it('PUT rejects unknown fields (.strict) with 400', async () => {
    const res = await callPut({ bogus: true });
    expect(res.status).toBe(400);
    expect(updateItemService).not.toHaveBeenCalled();
  });

  it('PUT rejects invalid JSON with 400', async () => {
    const { PUT } = await import('./route');
    const req = new NextRequest(`http://localhost/api/library/${ID}`, {
      method: 'PUT', body: '{not json', headers: { 'content-type': 'application/json' },
    });
    expect((await PUT(req, { params })).status).toBe(400);
  });

  it('DELETE soft-deletes and returns 204', async () => {
    deleteItemService.mockResolvedValue(undefined);
    const res = await callDelete();
    expect(res.status).toBe(204);
    expect(deleteItemService).toHaveBeenCalledWith(mockCtx, ['admin'], ID);
  });

  it('DELETE maps a service ForbiddenError to 403', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    deleteItemService.mockRejectedValueOnce(new ForbiddenError('library_admin_denied'));
    expect((await callDelete()).status).toBe(403);
  });
});
