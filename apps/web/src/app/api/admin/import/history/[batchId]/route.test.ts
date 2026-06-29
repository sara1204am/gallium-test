import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'r', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

vi.mock('@/server/http/with-auth', () => {
  const claims = { sub: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: ['o1'] };
  // biome-ignore lint/suspicious/noExplicitAny: test harness passthrough.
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

const getBatchDetail = vi.fn();
const getBatchRows = vi.fn();
vi.mock('@/server/services/data-import-history.service', () => ({
  getBatchDetail: (...a: unknown[]) => getBatchDetail(...a),
  getBatchRows: (...a: unknown[]) => getBatchRows(...a),
}));

const BATCH_ID = 'batch-1';
const params = Promise.resolve({ batchId: BATCH_ID });

async function callGet(query = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(
    new NextRequest(`http://localhost/api/admin/import/history/${BATCH_ID}${query}`),
    { params },
  );
}

describe('GET /api/admin/import/history/[batchId]', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    getBatchDetail.mockReset().mockResolvedValue({ id: BATCH_ID, status: 'DONE' });
    getBatchRows.mockReset().mockResolvedValue({ rows: [{ id: 'r1' }], total: 1, nextCursor: null });
  });

  it('returns batch detail without rows by default (200)', async () => {
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ batch: { id: BATCH_ID, status: 'DONE' }, rows: null, nextCursor: null });
    expect(getBatchRows).not.toHaveBeenCalled();
  });

  it('returns rows when include=rows (200)', async () => {
    const res = await callGet('?include=rows&limit=10');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.rows).toEqual([{ id: 'r1' }]);
    expect(getBatchRows).toHaveBeenCalled();
  });

  it('returns 400 on an invalid rows query', async () => {
    const res = await callGet('?include=rows&limit=9999');
    expect(res.status).toBe(400);
  });

  it('returns 403 when Casbin denies read', async () => {
    enforce.mockResolvedValueOnce(false);
    expect((await callGet()).status).toBe(403);
    expect(getBatchDetail).not.toHaveBeenCalled();
  });

  it('maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    getBatchDetail.mockRejectedValueOnce(new NotFoundError('batch_not_found'));
    expect((await callGet()).status).toBe(404);
  });
});
