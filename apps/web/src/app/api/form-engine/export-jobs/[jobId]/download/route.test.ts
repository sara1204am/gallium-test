import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// ── harness (mirrors app/api/**/route.test.ts) ───────────────────────────────
const findUnique = vi.fn();
const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = {
  requestId: 'test-request-id',
  ip: '127.0.0.1',
  prisma: { form_export_job: { findUnique: (...a: unknown[]) => findUnique(...a) } },
  redis: {},
  user: { id: 'user-1' },
  logger: mockLogger,
};

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

vi.mock('@/server/http/with-auth', () => {
  const claims = { sub: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: ['office-1'] };
  // biome-ignore lint/suspicious/noExplicitAny: test passthrough mirroring the wrapper.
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

vi.mock('@/server/storage/client', () => ({ s3Client: {} }));
vi.mock('@/server/storage/env', () => ({ storageEnv: { MINIO_BUCKET: 'bucket' } }));
const getSignedUrl = vi.fn();
vi.mock('@aws-sdk/s3-request-presigner', () => ({ getSignedUrl: (...a: unknown[]) => getSignedUrl(...a) }));
vi.mock('@aws-sdk/client-s3', () => ({ GetObjectCommand: class {} }));

const JOB = 'job-1';
const params = Promise.resolve({ jobId: JOB });
async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/form-engine/export-jobs/${JOB}/download`), { params });
}

describe('GET /api/form-engine/export-jobs/[jobId]/download', () => {
  beforeEach(() => {
    findUnique.mockReset();
    getSignedUrl.mockReset().mockResolvedValue('https://minio/presigned');
  });

  it('returns a presigned downloadUrl (200) for the owner', async () => {
    findUnique.mockResolvedValue({ id: JOB, requestedBy: 'user-1', status: 'done', storageKey: 'k' });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ downloadUrl: 'https://minio/presigned' });
  });

  it('404 when the job does not exist', async () => {
    findUnique.mockResolvedValue(null);
    expect((await callGet()).status).toBe(404);
  });

  it('403 when the caller is not the owner', async () => {
    findUnique.mockResolvedValue({ id: JOB, requestedBy: 'someone-else', status: 'done', storageKey: 'k' });
    expect((await callGet()).status).toBe(403);
  });

  it('400 when the job is not done yet', async () => {
    findUnique.mockResolvedValue({ id: JOB, requestedBy: 'user-1', status: 'running', storageKey: 'k' });
    expect((await callGet()).status).toBe(400);
  });
});
