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

const updateItemService = vi.fn();
const deleteItemService = vi.fn();
vi.mock('@/server/services/catalog.service', () => ({
  updateItemService: (...a: unknown[]) => updateItemService(...a),
  deleteItemService: (...a: unknown[]) => deleteItemService(...a),
}));

const ID = 'cat-1';
const ITEM = 'item-1';
const params = Promise.resolve({ id: ID, itemId: ITEM });

async function callPut(body: unknown): Promise<Response> {
  const { PUT } = await import('./route');
  const req = new NextRequest(`http://localhost/api/catalogs/${ID}/items/${ITEM}`, {
    method: 'PUT', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PUT(req, { params });
}
async function callDelete(): Promise<Response> {
  const { DELETE } = await import('./route');
  return DELETE(new NextRequest(`http://localhost/api/catalogs/${ID}/items/${ITEM}`, { method: 'DELETE' }), { params });
}

describe('PUT/DELETE /api/catalogs/[id]/items/[itemId]', () => {
  beforeEach(() => {
    updateItemService.mockReset();
    deleteItemService.mockReset();
  });

  it('PUT updates the item (200)', async () => {
    updateItemService.mockResolvedValue({ id: ITEM, label: 'New' });
    const res = await callPut({ label: 'New' });
    expect(res.status).toBe(200);
    expect(updateItemService).toHaveBeenCalledWith(mockCtx, ID, ITEM, { label: 'New' });
  });

  it('PUT rejects an unknown field (.strict) with 400 (never updates)', async () => {
    const res = await callPut({ bogus: 1 });
    expect(res.status).toBe(400);
    expect(updateItemService).not.toHaveBeenCalled();
  });

  it('DELETE removes the item and returns ok', async () => {
    deleteItemService.mockResolvedValue(undefined);
    const res = await callDelete();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(deleteItemService).toHaveBeenCalledWith(mockCtx, ID, ITEM);
  });

  it('PUT maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    updateItemService.mockRejectedValueOnce(new NotFoundError('item'));
    expect((await callPut({ label: 'x' })).status).toBe(404);
  });
});
