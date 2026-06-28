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

const listSavedSearchesService = vi.fn();
const createSavedSearchService = vi.fn();
vi.mock('@/server/services/address-book.service', () => ({
  listSavedSearchesService: (...a: unknown[]) => listSavedSearchesService(...a),
  createSavedSearchService: (...a: unknown[]) => createSavedSearchService(...a),
}));

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/address-book/saved-searches${qs}`), { params: Promise.resolve({}) });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/address-book/saved-searches', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('GET/POST /api/address-book/saved-searches', () => {
  beforeEach(() => {
    listSavedSearchesService.mockReset();
    createSavedSearchService.mockReset();
  });

  it('GET lists saved searches (200), forwarding officeId', async () => {
    listSavedSearchesService.mockResolvedValue([{ id: 's1' }]);
    const res = await callGet('?officeId=office-9');
    expect(res.status).toBe(200);
    expect(listSavedSearchesService).toHaveBeenCalledWith(mockCtx, ['admin'], 'user-1', 'office-9');
  });

  it('POST creates a saved search (201)', async () => {
    createSavedSearchService.mockResolvedValue({ id: 's1' });
    const body = { name: 'Active in Office 9', filters: { search: 'ada' } };
    const res = await callPost(body);
    expect(res.status).toBe(201);
    expect(createSavedSearchService).toHaveBeenCalledWith(mockCtx, ['admin'], 'user-1', expect.objectContaining(body));
  });

  it('POST rejects a missing name with 400 (never creates)', async () => {
    const res = await callPost({ filters: {} });
    expect(res.status).toBe(400);
    expect(createSavedSearchService).not.toHaveBeenCalled();
  });

  it('POST maps a service ForbiddenError to 403', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    createSavedSearchService.mockRejectedValueOnce(new ForbiddenError('forbidden'));
    expect((await callPost({ name: 'x', filters: {} })).status).toBe(403);
  });
});
