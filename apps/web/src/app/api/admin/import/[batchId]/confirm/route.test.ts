import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const prisma = {
  data_import_batch: { findUnique: vi.fn(), update: vi.fn() },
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

const queueAdd = vi.fn();
vi.mock('@/server/queues/data-import-execute.queue', () => ({
  dataImportExecuteQueue: { add: (...a: unknown[]) => queueAdd(...a) },
}));

const BATCH_ID = 'batch-1';
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/admin/import/${BATCH_ID}/confirm`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({ batchId: BATCH_ID }) });
}

const validBody = { mapping: { email: 'email' }, duplicateStrategy: 'skip' };

describe('POST /api/admin/import/[batchId]/confirm', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    prisma.data_import_batch.findUnique.mockReset().mockResolvedValue({
      id: BATCH_ID, userId: 'user-1', entityType: 'beneficiary', status: 'MAPPING', duplicateStrategy: 'skip',
    });
    prisma.data_import_batch.update.mockReset().mockResolvedValue({ id: BATCH_ID });
    queueAdd.mockReset().mockResolvedValue({ id: 'job-1' });
  });

  it('queues the execute job and returns 202', async () => {
    const res = await callPost(validBody);
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ batchId: BATCH_ID, jobId: 'job-1', status: 'QUEUED' });
    expect(queueAdd).toHaveBeenCalledWith('execute', { batchId: BATCH_ID, userId: 'user-1' });
  });

  it('returns 404 when the batch is missing', async () => {
    prisma.data_import_batch.findUnique.mockResolvedValue(null);
    expect((await callPost(validBody)).status).toBe(404);
    expect(queueAdd).not.toHaveBeenCalled();
  });

  it('returns 403 when the caller is not the owner', async () => {
    prisma.data_import_batch.findUnique.mockResolvedValue({
      id: BATCH_ID, userId: 'someone-else', entityType: 'beneficiary', status: 'MAPPING', duplicateStrategy: 'skip',
    });
    expect((await callPost(validBody)).status).toBe(403);
  });

  it('returns 409 when the batch is not in a confirmable status', async () => {
    prisma.data_import_batch.findUnique.mockResolvedValue({
      id: BATCH_ID, userId: 'user-1', entityType: 'beneficiary', status: 'QUEUED', duplicateStrategy: 'skip',
    });
    expect((await callPost(validBody)).status).toBe(409);
    expect(queueAdd).not.toHaveBeenCalled();
  });

  it('rejects an invalid body (mapping not a record) with 400', async () => {
    const res = await callPost({ mapping: 'nope' });
    expect(res.status).toBe(400);
    expect(queueAdd).not.toHaveBeenCalled();
  });
});
