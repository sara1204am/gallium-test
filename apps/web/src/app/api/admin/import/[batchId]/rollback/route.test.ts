import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const prisma = {
  data_import_batch: { findUnique: vi.fn(), update: vi.fn() },
  entity_version_log: { findMany: vi.fn() },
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

const deleteRecords = vi.fn();
vi.mock('@/server/services/data-import-registry.service', () => ({
  deleteRecords: (...a: unknown[]) => deleteRecords(...a),
}));

const BATCH_ID = 'batch-1';
async function callPost(): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/admin/import/${BATCH_ID}/rollback`, { method: 'POST' });
  return POST(req, { params: Promise.resolve({ batchId: BATCH_ID }) });
}

describe('POST /api/admin/import/[batchId]/rollback', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    prisma.data_import_batch.findUnique.mockReset().mockResolvedValue({
      id: BATCH_ID, userId: 'user-1', entityType: 'beneficiary', status: 'DONE',
    });
    prisma.data_import_batch.update.mockReset().mockResolvedValue({ id: BATCH_ID });
    prisma.entity_version_log.findMany.mockReset().mockResolvedValue([]);
    prisma.data_import_row.findMany.mockReset().mockResolvedValue([
      { entityId: 'e1' }, { entityId: 'e2' },
    ]);
    deleteRecords.mockReset().mockResolvedValue({ count: 2 });
  });

  it('rolls back created rows and returns counts (200)', async () => {
    const res = await callPost();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ batchId: BATCH_ID, restoredCount: 0, deletedCount: 2 });
    expect(deleteRecords).toHaveBeenCalledWith('beneficiary', ['e1', 'e2']);
    expect(prisma.data_import_batch.update).toHaveBeenCalledWith({
      where: { id: BATCH_ID }, data: expect.objectContaining({ status: 'ROLLED_BACK' }),
    });
  });

  it('returns 404 when the batch is missing', async () => {
    prisma.data_import_batch.findUnique.mockResolvedValue(null);
    expect((await callPost()).status).toBe(404);
    expect(deleteRecords).not.toHaveBeenCalled();
  });

  it('returns 403 when the caller is not the owner', async () => {
    prisma.data_import_batch.findUnique.mockResolvedValue({
      id: BATCH_ID, userId: 'someone-else', entityType: 'beneficiary', status: 'DONE',
    });
    expect((await callPost()).status).toBe(403);
  });

  it('returns 409 when the batch was already rolled back', async () => {
    prisma.data_import_batch.findUnique.mockResolvedValue({
      id: BATCH_ID, userId: 'user-1', entityType: 'beneficiary', status: 'ROLLED_BACK',
    });
    expect((await callPost()).status).toBe(409);
    expect(deleteRecords).not.toHaveBeenCalled();
  });

  it('returns 403 on an ACL rollback denial', async () => {
    enforce.mockResolvedValue(false);
    expect((await callPost()).status).toBe(403);
  });
});
