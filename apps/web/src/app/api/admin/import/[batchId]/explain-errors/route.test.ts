import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const batchFindUnique = vi.fn();
const rowFindMany = vi.fn();
const mockCtx = {
  requestId: 'test-request-id',
  ip: '127.0.0.1',
  prisma: {
    data_import_batch: { findUnique: (...a: unknown[]) => batchFindUnique(...a) },
    data_import_row: { findMany: (...a: unknown[]) => rowFindMany(...a) },
  },
  redis: {},
  logger: mockLogger,
};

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

const discoverEntityFields = vi.fn();
vi.mock('@/server/services/data-import-autodiscovery.service', () => ({
  discoverEntityFields: (...a: unknown[]) => discoverEntityFields(...a),
}));
const explainErrors = vi.fn();
vi.mock('@/server/services/data-import-ai-error-explainer.service', () => ({
  explainErrors: (...a: unknown[]) => explainErrors(...a),
}));

const BATCH_ID = 'batch-1';
const params = Promise.resolve({ batchId: BATCH_ID });

async function callPost(): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/admin/import/${BATCH_ID}/explain-errors`, { method: 'POST' });
  return POST(req, { params });
}

describe('POST /api/admin/import/[batchId]/explain-errors', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    batchFindUnique.mockReset();
    rowFindMany.mockReset();
    discoverEntityFields.mockReset().mockReturnValue([{ name: 'firstName' }]);
    explainErrors.mockReset();
  });

  it('returns the AI explanation (200)', async () => {
    batchFindUnique.mockResolvedValue({ id: BATCH_ID, userId: 'user-1', entityType: 'beneficiary' });
    rowFindMany.mockResolvedValue([
      { rowIndex: 0, fieldErrors: [{ field: 'firstName', code: 'required' }], rawData: { firstName: '' } },
    ]);
    explainErrors.mockResolvedValue({ summary: 'fix names' });
    const res = await callPost();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ summary: 'fix names' });
    expect(explainErrors).toHaveBeenCalledWith(
      mockCtx,
      expect.objectContaining({ errors: expect.any(Array), fields: [{ name: 'firstName' }] }),
    );
  });

  it('returns 404 when the batch is missing', async () => {
    batchFindUnique.mockResolvedValue(null);
    const res = await callPost();
    expect(res.status).toBe(404);
    expect(explainErrors).not.toHaveBeenCalled();
  });

  it('returns 403 when the caller is not the batch owner', async () => {
    batchFindUnique.mockResolvedValue({ id: BATCH_ID, userId: 'someone-else', entityType: 'beneficiary' });
    const res = await callPost();
    expect(res.status).toBe(403);
    expect(explainErrors).not.toHaveBeenCalled();
  });

  it('returns 403 when the ACL denies write', async () => {
    batchFindUnique.mockResolvedValue({ id: BATCH_ID, userId: 'user-1', entityType: 'beneficiary' });
    enforce.mockResolvedValue(false);
    const res = await callPost();
    expect(res.status).toBe(403);
    expect(explainErrors).not.toHaveBeenCalled();
  });
});
