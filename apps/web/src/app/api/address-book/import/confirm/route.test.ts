import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const batchCreate = vi.fn();
const batchUpdate = vi.fn();
const rowCreateMany = vi.fn();
const mockCtx = {
  requestId: 'test-request-id', ip: '127.0.0.1', logger: mockLogger, redis: {},
  prisma: {
    data_import_batch: {
      create: (...a: unknown[]) => batchCreate(...a),
      update: (...a: unknown[]) => batchUpdate(...a),
    },
    data_import_row: { createMany: (...a: unknown[]) => rowCreateMany(...a) },
  },
} as unknown as RequestContext;

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

const claims = { sub: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: ['office-1'] };
vi.mock('@/server/http/with-auth', () => {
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

const queueAdd = vi.fn();
vi.mock('@/server/queues/data-import-execute.queue', () => ({
  dataImportExecuteQueue: { add: (...a: unknown[]) => queueAdd(...a) },
}));

const discoverEntityFields = vi.fn();
vi.mock('@/server/services/data-import-autodiscovery.service', () => ({
  discoverEntityFields: (...a: unknown[]) => discoverEntityFields(...a),
}));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/address-book/import/confirm', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

const goodRow = { firstName: 'Ada', lastName: 'Lovelace' };

describe('POST /api/address-book/import/confirm', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    discoverEntityFields.mockReset().mockReturnValue([{ name: 'firstName' }, { name: 'lastName' }]);
    batchCreate.mockReset().mockResolvedValue({ id: 'batch-1' });
    batchUpdate.mockReset().mockResolvedValue({});
    rowCreateMany.mockReset().mockResolvedValue({ count: 1 });
    queueAdd.mockReset().mockResolvedValue({ id: 'job-1' });
  });

  it('queues an import batch and returns 202', async () => {
    const res = await callPost({ rows: [goodRow], strategy: 'skip' });
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ batchId: 'batch-1', jobId: 'job-1', status: 'QUEUED', totalRows: 1 });
    expect(batchCreate).toHaveBeenCalledTimes(1);
    expect(rowCreateMany).toHaveBeenCalledTimes(1);
    expect(queueAdd).toHaveBeenCalledWith('execute', { batchId: 'batch-1', userId: claims.sub });
    expect(batchUpdate).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'batch-1' }, data: expect.objectContaining({ jobId: 'job-1' }),
    }));
  });

  it('→ 403 when ACL denies data_import write (never touches the DB)', async () => {
    enforce.mockResolvedValue(false);
    const res = await callPost({ rows: [goodRow] });
    expect(res.status).toBe(403);
    expect(batchCreate).not.toHaveBeenCalled();
    expect(queueAdd).not.toHaveBeenCalled();
  });

  it('→ 400 when a row is invalid (missing firstName)', async () => {
    const res = await callPost({ rows: [{ lastName: 'X' }] });
    expect(res.status).toBe(400);
    expect(batchCreate).not.toHaveBeenCalled();
  });
});
