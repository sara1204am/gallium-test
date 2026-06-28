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

const enforce = vi.fn();
vi.mock('@/server/auth/acl', () => ({ enforce: (...a: unknown[]) => enforce(...a) }));

const listBatchesForUser = vi.fn();
vi.mock('@/server/services/data-import-history.service', () => ({
  listBatchesForUser: (...a: unknown[]) => listBatchesForUser(...a),
}));

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/admin/import/history?${qs}`), { params: Promise.resolve({}) });
}

describe('GET /api/admin/import/history', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    listBatchesForUser.mockReset();
  });

  it('lists batches for the caller with parsed filters (200)', async () => {
    listBatchesForUser.mockResolvedValue({ rows: [{ id: 'b1' }], nextCursor: 'c2' });
    const res = await callGet('level=SINGLE&limit=10');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ batches: [{ id: 'b1' }], nextCursor: 'c2' });
    expect(listBatchesForUser).toHaveBeenCalledWith(
      mockCtx, 'user-1', expect.objectContaining({ level: 'SINGLE', limit: 10 }),
    );
  });

  it('rejects an invalid level with 400', async () => {
    const res = await callGet('level=BOGUS');
    expect(res.status).toBe(400);
    expect(listBatchesForUser).not.toHaveBeenCalled();
  });

  it('returns 403 when the ACL denies history read', async () => {
    enforce.mockResolvedValue(false);
    const res = await callGet();
    expect(res.status).toBe(403);
    expect(listBatchesForUser).not.toHaveBeenCalled();
  });
});
