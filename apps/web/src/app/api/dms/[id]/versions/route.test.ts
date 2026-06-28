import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// ── harness mocks (mirrors app/api/**/route.test.ts) ──────────────────────────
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

const initVersionUpload = vi.fn();
const listVersions = vi.fn();
vi.mock('@/server/services/dms.service', () => ({
  initVersionUpload: (...a: unknown[]) => initVersionUpload(...a),
  listVersions: (...a: unknown[]) => listVersions(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const params = Promise.resolve({ id: ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/dms/${ID}/versions`), { params });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/dms/${ID}/versions`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params });
}

const validBody = { fileName: 'v2.pdf', fileMime: 'application/pdf', fileSize: 2048 };

describe('GET/POST /api/dms/[id]/versions', () => {
  beforeEach(() => {
    initVersionUpload.mockReset();
    listVersions.mockReset();
  });

  it('GET lists versions (200) wrapped in items', async () => {
    listVersions.mockResolvedValue([{ id: 'v1' }]);
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ items: [{ id: 'v1' }] });
    expect(listVersions).toHaveBeenCalledWith(mockCtx, ['admin'], ID);
  });

  it('POST inits a version upload (200)', async () => {
    initVersionUpload.mockResolvedValue({ versionId: 'v2', presignedUrl: 'https://minio/put' });
    const res = await callPost(validBody);
    expect(res.status).toBe(200);
    expect(initVersionUpload).toHaveBeenCalledWith(mockCtx, ['admin'], 'user-1', ID, expect.objectContaining({ fileName: 'v2.pdf' }));
  });

  it('POST rejects unknown fields (.strict) with 400', async () => {
    const res = await callPost({ ...validBody, bogus: 1 });
    expect(res.status).toBe(400);
    expect(initVersionUpload).not.toHaveBeenCalled();
  });

  it('POST maps a NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    initVersionUpload.mockRejectedValue(new NotFoundError('dms'));
    expect((await callPost(validBody)).status).toBe(404);
  });
});
