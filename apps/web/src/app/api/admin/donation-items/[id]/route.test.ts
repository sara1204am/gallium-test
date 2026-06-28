import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger } as unknown as RequestContext;

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

vi.mock('@/server/http/with-auth', () => {
  // biome-ignore lint/suspicious/noExplicitAny: test harness passthrough mirroring the wrapper's generic signature.
  const withAuth = (handler: any) => async (req: any, routeCtx?: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError, ValidationError } = await import('@/server/http/errors');
    const { ZodError } = await import('zod');
    const claims = { sub: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: ['office-1'] };
    try {
      const params = routeCtx?.params ? await routeCtx.params : {};
      return await handler({ req, ctx: mockCtx, claims, params });
    } catch (e) {
      if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { withAuth, requireAuth: vi.fn() };
});

const deleteDonationItemService = vi.fn();
const getDonationItemService = vi.fn();
const updateDonationItemService = vi.fn();
vi.mock('@/server/services/donation-item.service', () => ({
  deleteDonationItemService: (...a: unknown[]) => deleteDonationItemService(...a),
  getDonationItemService: (...a: unknown[]) => getDonationItemService(...a),
  updateDonationItemService: (...a: unknown[]) => updateDonationItemService(...a),
}));

const ID = 'di-1';
const params = Promise.resolve({ id: ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/admin/donation-items/${ID}`), { params });
}
async function callPut(body: unknown): Promise<Response> {
  const { PUT } = await import('./route');
  const req = new NextRequest(`http://localhost/api/admin/donation-items/${ID}`, {
    method: 'PUT', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PUT(req, { params });
}
async function callDelete(): Promise<Response> {
  const { DELETE } = await import('./route');
  return DELETE(new NextRequest(`http://localhost/api/admin/donation-items/${ID}`, { method: 'DELETE' }), { params });
}

describe('GET/PUT/DELETE /api/admin/donation-items/[id]', () => {
  beforeEach(() => {
    deleteDonationItemService.mockReset();
    getDonationItemService.mockReset();
    updateDonationItemService.mockReset();
  });

  it('GET returns the item (200) scoped by id', async () => {
    getDonationItemService.mockResolvedValue({ id: ID });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(getDonationItemService).toHaveBeenCalledWith(mockCtx, ID);
  });

  it('PUT updates and returns 200 with parsed input', async () => {
    updateDonationItemService.mockResolvedValue({ id: ID, name: 'Blanket' });
    const res = await callPut({ name: 'Blanket' });
    expect(res.status).toBe(200);
    expect(updateDonationItemService).toHaveBeenCalledWith(mockCtx, ID, { name: 'Blanket' });
  });

  it('PUT rejects the immutable code field (.omit) with 400', async () => {
    const res = await callPut({ code: 'NEW' });
    expect(res.status).toBe(400);
    expect(updateDonationItemService).not.toHaveBeenCalled();
  });

  it('DELETE returns ok', async () => {
    deleteDonationItemService.mockResolvedValue(undefined);
    const res = await callDelete();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(deleteDonationItemService).toHaveBeenCalledWith(mockCtx, ID);
  });

  it('DELETE maps a service ConflictError to 409 (in use)', async () => {
    const { ConflictError } = await import('@/server/http/errors');
    deleteDonationItemService.mockRejectedValue(new ConflictError('in_use'));
    expect((await callDelete()).status).toBe(409);
  });
});
