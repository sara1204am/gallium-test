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

const checkLibraryUploadRate = vi.fn().mockResolvedValue(undefined);
vi.mock('@/server/auth/rate-limit', () => ({
  checkLibraryUploadRate: (...a: unknown[]) => checkLibraryUploadRate(...a),
}));

const replaceFileInit = vi.fn();
vi.mock('@/server/services/library.service', () => ({
  replaceFileInit: (...a: unknown[]) => replaceFileInit(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const params = Promise.resolve({ id: ID });
const validBody = { fileName: 'doc.pdf', fileMime: 'application/pdf', fileSize: 1000 };

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/library/${ID}/replace`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params });
}

describe('POST /api/library/[id]/replace', () => {
  beforeEach(() => {
    checkLibraryUploadRate.mockReset().mockResolvedValue(undefined);
    replaceFileInit.mockReset();
  });

  it('returns the replace init result (201)', async () => {
    replaceFileInit.mockResolvedValue({ mode: 'single', uploadUrl: 'https://minio/put', snapshotVersion: 1 });
    const res = await callPost(validBody);
    expect(res.status).toBe(201);
    expect(checkLibraryUploadRate).toHaveBeenCalledWith('user-1');
    expect(replaceFileInit).toHaveBeenCalledWith(mockCtx, ['admin'], 'user-1', ID, validBody);
  });

  it('rejects unknown fields (.strict) with 400', async () => {
    const res = await callPost({ ...validBody, bogus: true });
    expect(res.status).toBe(400);
    expect(replaceFileInit).not.toHaveBeenCalled();
  });

  it('rejects invalid JSON with 400', async () => {
    const { POST } = await import('./route');
    const req = new NextRequest(`http://localhost/api/library/${ID}/replace`, {
      method: 'POST', body: '{bad', headers: { 'content-type': 'application/json' },
    });
    expect((await POST(req, { params })).status).toBe(400);
  });

  it('maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    replaceFileInit.mockRejectedValueOnce(new NotFoundError('library_not_found'));
    expect((await callPost(validBody)).status).toBe(404);
  });
});
