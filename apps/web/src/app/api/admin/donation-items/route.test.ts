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
  return { requireAuth, withAuth };
});

const listDonationItemsService = vi.fn();
const createDonationItemService = vi.fn();
vi.mock('@/server/services/donation-item.service', () => ({
  listDonationItemsService: (...a: unknown[]) => listDonationItemsService(...a),
  createDonationItemService: (...a: unknown[]) => createDonationItemService(...a),
}));

const url = 'http://localhost/api/admin/donation-items';

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`${url}${qs}`), { params: Promise.resolve({}) });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(url, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

const goodItem = { code: 'BLANKET', name: 'Blanket' };

describe('GET/POST /api/admin/donation-items', () => {
  beforeEach(() => {
    listDonationItemsService.mockReset();
    createDonationItemService.mockReset();
  });

  it('GET lists items (200) with the parsed query', async () => {
    listDonationItemsService.mockResolvedValue({ items: [{ id: 'd1' }], nextCursor: null });
    const res = await callGet('?limit=10&search=blank');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ items: [{ id: 'd1' }], nextCursor: null });
    expect(listDonationItemsService).toHaveBeenCalledWith(mockCtx, { limit: 10, search: 'blank' });
  });

  it('POST creates an item and returns 201', async () => {
    createDonationItemService.mockResolvedValue({ id: 'd2', ...goodItem });
    const res = await callPost(goodItem);
    expect(res.status).toBe(201);
    expect(createDonationItemService).toHaveBeenCalledWith(mockCtx, goodItem);
  });

  it('POST rejects an invalid body with 400 (bad code)', async () => {
    const res = await callPost({ code: 'bad code', name: 'x' });
    expect(res.status).toBe(400);
    expect(createDonationItemService).not.toHaveBeenCalled();
  });

  it('POST maps a thrown service error to its status (409 duplicate code)', async () => {
    const { ConflictError } = await import('@/server/http/errors');
    createDonationItemService.mockRejectedValueOnce(new ConflictError('duplicate_code'));
    expect((await callPost(goodItem)).status).toBe(409);
  });
});
