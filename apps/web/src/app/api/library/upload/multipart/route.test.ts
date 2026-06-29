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
  return { requireAuth, withAuth, assertSyncV2: vi.fn(() => null) };
});

const checkLibraryUploadRate = vi.fn();
vi.mock('@/server/auth/rate-limit', () => ({
  checkLibraryUploadRate: (...a: unknown[]) => checkLibraryUploadRate(...a),
}));

const initMultipartUpload = vi.fn();
vi.mock('@/server/services/library.service', () => ({
  initMultipartUpload: (...a: unknown[]) => initMultipartUpload(...a),
}));

const validBody = {
  name: 'My video',
  type: 'video',
  fileName: 'clip.mp4',
  fileMime: 'video/mp4',
  fileSize: 1048576,
};

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/library/upload/multipart', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('POST /api/library/upload/multipart', () => {
  beforeEach(() => {
    checkLibraryUploadRate.mockReset().mockResolvedValue(undefined);
    initMultipartUpload.mockReset();
  });

  it('initiates a multipart upload and returns 201', async () => {
    initMultipartUpload.mockResolvedValue({ uploadId: 'up-1' });
    const res = await callPost(validBody);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ uploadId: 'up-1' });
    expect(checkLibraryUploadRate).toHaveBeenCalledWith('user-1');
    expect(initMultipartUpload).toHaveBeenCalledWith(mockCtx, ['admin'], 'user-1', expect.objectContaining({ name: 'My video' }));
  });

  it('short-circuits with 429 when rate-limited', async () => {
    const { RateLimitError } = await import('@/server/http/errors');
    checkLibraryUploadRate.mockRejectedValue(new RateLimitError(60));
    const res = await callPost(validBody);
    expect(res.status).toBe(429);
    expect(initMultipartUpload).not.toHaveBeenCalled();
  });

  it('rejects an invalid body with 400', async () => {
    const res = await callPost({ name: '' });
    expect(res.status).toBe(400);
    expect(initMultipartUpload).not.toHaveBeenCalled();
  });
});
