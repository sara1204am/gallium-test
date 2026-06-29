import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const batchFindUnique = vi.fn();
const batchUpdate = vi.fn();
const mockCtx = {
  requestId: 'r', ip: '127.0.0.1', redis: {}, logger: mockLogger,
  prisma: {
    data_import_batch: {
      findUnique: (...a: unknown[]) => batchFindUnique(...a),
      update: (...a: unknown[]) => batchUpdate(...a),
    },
  },
};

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

const queueAdd = vi.fn();
vi.mock('@/server/queues/data-import-validate.queue', () => ({
  dataImportValidateQueue: { add: (...a: unknown[]) => queueAdd(...a) },
}));

const BATCH_ID = 'batch-1';
const params = Promise.resolve({ batchId: BATCH_ID });

async function callPost(): Promise<Response> {
  const { POST } = await import('./route');
  return POST(
    new NextRequest(`http://localhost/api/admin/import/${BATCH_ID}/validate`, { method: 'POST' }),
    { params },
  );
}

function freshBatch() {
  return { id: BATCH_ID, userId: 'user-1', entityType: 'beneficiary', status: 'MAPPING', validationStatus: 'NONE' };
}

describe('POST /api/admin/import/[batchId]/validate', () => {
  beforeEach(() => {
    batchFindUnique.mockReset().mockResolvedValue(freshBatch());
    batchUpdate.mockReset().mockResolvedValue(undefined);
    enforce.mockReset().mockResolvedValue(true);
    queueAdd.mockReset().mockResolvedValue({ id: 'job-1' });
  });

  it('enqueues a validate job (202)', async () => {
    const res = await callPost();
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ batchId: BATCH_ID, jobId: 'job-1', status: 'VALIDATING' });
    expect(batchUpdate).toHaveBeenCalled();
  });

  it('returns 404 when the batch is missing', async () => {
    batchFindUnique.mockResolvedValueOnce(null);
    expect((await callPost()).status).toBe(404);
  });

  it('returns 403 when the caller is not the owner', async () => {
    batchFindUnique.mockResolvedValueOnce({ ...freshBatch(), userId: 'other' });
    expect((await callPost()).status).toBe(403);
  });

  it('returns 403 when Casbin denies write', async () => {
    enforce.mockResolvedValueOnce(false);
    expect((await callPost()).status).toBe(403);
    expect(queueAdd).not.toHaveBeenCalled();
  });

  it('returns 409 when the batch is already validated', async () => {
    batchFindUnique.mockResolvedValueOnce({
      ...freshBatch(), status: 'DONE', validationStatus: 'VALIDATED',
    });
    expect((await callPost()).status).toBe(409);
    expect(queueAdd).not.toHaveBeenCalled();
  });
});
