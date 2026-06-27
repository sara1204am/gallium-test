import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const prisma = {
  data_import_batch: { findUnique: vi.fn() },
  data_import_row: { findMany: vi.fn() },
};
const mockCtx = {
  requestId: 'test-request-id', ip: '127.0.0.1', prisma, redis: {}, logger: mockLogger,
} as unknown as RequestContext;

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

const enforce = vi.fn();
vi.mock('@/server/auth/acl', () => ({ enforce: (...a: unknown[]) => enforce(...a) }));

const computeRowDiff = vi.fn();
vi.mock('@/server/services/data-import-diff.service', () => ({
  computeRowDiff: (...a: unknown[]) => computeRowDiff(...a),
}));

const BATCH_ID = 'batch-1';
async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  const req = new NextRequest(`http://localhost/api/admin/import/${BATCH_ID}/diff${qs}`);
  return GET(req, { params: Promise.resolve({ batchId: BATCH_ID }) });
}

describe('GET /api/admin/import/[batchId]/diff', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    prisma.data_import_batch.findUnique.mockReset().mockResolvedValue({
      id: BATCH_ID, userId: 'user-1', entityType: 'beneficiary',
    });
    prisma.data_import_row.findMany.mockReset().mockResolvedValue([
      { id: 'r1', rowIndex: 0, entityId: 'e1', rawData: { email: 'a@b.com' }, diffJson: { email: { from: 'x', to: 'y' } } },
    ]);
    computeRowDiff.mockReset().mockReturnValue({ email: { from: null, to: 'a@b.com' } });
  });

  // NOTE: the route's `recompute` is a string ('true'|'false'); `if (!input.recompute)`
  // is therefore always false (a non-empty string is truthy), so the handler always
  // takes the recompute branch. These two cases pin that actual behavior.
  it('returns recomputed diffs (200) with the default query', async () => {
    const res = await callGet();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.diffs[0]).toMatchObject({ rowId: 'r1', diff: { email: { from: null, to: 'a@b.com' } } });
    expect(computeRowDiff).toHaveBeenCalled();
  });

  it('recomputes diffs when recompute=true', async () => {
    const res = await callGet('?recompute=true');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.diffs[0].diff).toEqual({ email: { from: null, to: 'a@b.com' } });
    expect(computeRowDiff).toHaveBeenCalled();
  });

  it('returns 404 when the batch is missing', async () => {
    prisma.data_import_batch.findUnique.mockResolvedValue(null);
    expect((await callGet()).status).toBe(404);
  });

  it('returns 403 when the caller is not the owner', async () => {
    prisma.data_import_batch.findUnique.mockResolvedValue({
      id: BATCH_ID, userId: 'someone-else', entityType: 'beneficiary',
    });
    expect((await callGet()).status).toBe(403);
  });

  it('returns 403 on an ACL read denial', async () => {
    enforce.mockResolvedValue(false);
    expect((await callGet()).status).toBe(403);
  });

  it('rejects an invalid query (limit > 200) with 400', async () => {
    expect((await callGet('?limit=9999')).status).toBe(400);
  });
});
