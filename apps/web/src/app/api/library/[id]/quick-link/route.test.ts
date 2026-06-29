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

const enableQuickLink = vi.fn();
const disableQuickLink = vi.fn();
vi.mock('@/server/services/library.service', () => ({
  enableQuickLink: (...a: unknown[]) => enableQuickLink(...a),
  disableQuickLink: (...a: unknown[]) => disableQuickLink(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const params = Promise.resolve({ id: ID });

async function callPost(): Promise<Response> {
  const { POST } = await import('./route');
  return POST(new NextRequest(`http://localhost/api/library/${ID}/quick-link`, { method: 'POST' }), { params });
}
async function callDelete(): Promise<Response> {
  const { DELETE } = await import('./route');
  return DELETE(new NextRequest(`http://localhost/api/library/${ID}/quick-link`, { method: 'DELETE' }), { params });
}

describe('POST/DELETE /api/library/[id]/quick-link', () => {
  beforeEach(() => {
    enableQuickLink.mockReset();
    disableQuickLink.mockReset();
  });

  it('POST enables sharing and returns the quick link', async () => {
    enableQuickLink.mockResolvedValue({ quickLink: 'slug', url: 'http://app/library/ql/slug' });
    const res = await callPost();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ quickLink: 'slug', url: 'http://app/library/ql/slug' });
    expect(enableQuickLink).toHaveBeenCalledWith(mockCtx, ['admin'], ID);
  });

  it('POST maps a service ValidationError to 400 (item not published)', async () => {
    const { ValidationError } = await import('@/server/http/errors');
    enableQuickLink.mockRejectedValueOnce(new ValidationError({ status: ['x'] }));
    expect((await callPost()).status).toBe(400);
  });

  it('DELETE revokes sharing and returns 204', async () => {
    disableQuickLink.mockResolvedValue(undefined);
    const res = await callDelete();
    expect(res.status).toBe(204);
    expect(disableQuickLink).toHaveBeenCalledWith(mockCtx, ['admin'], ID);
  });

  it('DELETE maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    disableQuickLink.mockRejectedValueOnce(new NotFoundError('library_not_found'));
    expect((await callDelete()).status).toBe(404);
  });
});
