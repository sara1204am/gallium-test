import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger } as unknown as RequestContext;

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

// withAuth passthrough: injects claims, maps thrown typed errors like the real
// wrapper, and forwards resolved route params.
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

const createOfficeService = vi.fn();
const listOfficeTreeService = vi.fn();
const listOfficesFlatService = vi.fn();
vi.mock('@/server/services/office.service', () => ({
  createOfficeService: (...a: unknown[]) => createOfficeService(...a),
  listOfficeTreeService: (...a: unknown[]) => listOfficeTreeService(...a),
  listOfficesFlatService: (...a: unknown[]) => listOfficesFlatService(...a),
}));

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/admin/offices${qs}`), { params: Promise.resolve({}) });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/admin/offices', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('GET/POST /api/admin/offices', () => {
  beforeEach(() => {
    createOfficeService.mockReset();
    listOfficeTreeService.mockReset();
    listOfficesFlatService.mockReset();
  });

  it('GET returns the flat list (200) with parsed paging query', async () => {
    listOfficesFlatService.mockResolvedValue({ items: [], nextCursor: null });
    const res = await callGet('?limit=10&search=hq');
    expect(res.status).toBe(200);
    expect(listOfficesFlatService).toHaveBeenCalledWith(mockCtx, { cursor: undefined, limit: 10, search: 'hq' });
    expect(listOfficeTreeService).not.toHaveBeenCalled();
  });

  it('GET returns the tree when ?tree=true', async () => {
    listOfficeTreeService.mockResolvedValue([{ id: 'o1' }]);
    const res = await callGet('?tree=true');
    expect(res.status).toBe(200);
    expect(listOfficeTreeService).toHaveBeenCalledWith(mockCtx);
    expect(listOfficesFlatService).not.toHaveBeenCalled();
  });

  it('GET rejects an out-of-range limit with 400', async () => {
    const res = await callGet('?limit=999');
    expect(res.status).toBe(400);
    expect(listOfficesFlatService).not.toHaveBeenCalled();
  });

  it('POST creates an office and returns 201 with parsed input', async () => {
    createOfficeService.mockResolvedValue({ id: 'o1', code: 'HQ' });
    const res = await callPost({ code: 'HQ', name: 'Head office' });
    expect(res.status).toBe(201);
    expect(createOfficeService).toHaveBeenCalledWith(mockCtx, { code: 'HQ', name: 'Head office' });
  });

  it('POST rejects an unknown field (.strict) with 400', async () => {
    const res = await callPost({ code: 'HQ', bogus: 1 });
    expect(res.status).toBe(400);
    expect(createOfficeService).not.toHaveBeenCalled();
  });

  it('POST maps a service ConflictError to 409', async () => {
    const { ConflictError } = await import('@/server/http/errors');
    createOfficeService.mockRejectedValue(new ConflictError('code_taken'));
    expect((await callPost({ code: 'HQ' })).status).toBe(409);
  });
});
