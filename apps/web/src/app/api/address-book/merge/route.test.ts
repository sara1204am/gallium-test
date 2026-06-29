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

const mergeContactsService = vi.fn();
vi.mock('@/server/services/address-book.service', () => ({
  mergeContactsService: (...a: unknown[]) => mergeContactsService(...a),
}));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/address-book/merge', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('POST /api/address-book/merge', () => {
  beforeEach(() => mergeContactsService.mockReset());

  it('merges and returns 204', async () => {
    mergeContactsService.mockResolvedValue(undefined);
    const body = { targetId: 'c1', sourceId: 'c2' };
    const res = await callPost(body);
    expect(res.status).toBe(204);
    expect(mergeContactsService).toHaveBeenCalledWith(mockCtx, ['admin'], body);
  });

  it('rejects merging a contact into itself with 400 (.refine) (never merges)', async () => {
    const res = await callPost({ targetId: 'c1', sourceId: 'c1' });
    expect(res.status).toBe(400);
    expect(mergeContactsService).not.toHaveBeenCalled();
  });

  it('maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    mergeContactsService.mockRejectedValueOnce(new NotFoundError('contact'));
    expect((await callPost({ targetId: 'c1', sourceId: 'c2' })).status).toBe(404);
  });
});
