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

const completeMultipartUpload = vi.fn();
vi.mock('@/server/services/library.service', () => ({
  completeMultipartUpload: (...a: unknown[]) => completeMultipartUpload(...a),
}));

const SESSION_ID = '11111111-1111-1111-1111-111111111111';
const params = Promise.resolve({ id: SESSION_ID });
const validBody = { parts: [{ partNumber: 1, etag: 'abc' }] };

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/library/upload/multipart/${SESSION_ID}/complete`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params });
}

describe('POST /api/library/upload/multipart/[id]/complete', () => {
  beforeEach(() => {
    completeMultipartUpload.mockReset();
  });

  it('completes the upload and returns the item (200)', async () => {
    completeMultipartUpload.mockResolvedValue({ id: 'lib1', scanStatus: 'PENDING' });
    const res = await callPost(validBody);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: 'lib1', scanStatus: 'PENDING' });
    expect(completeMultipartUpload).toHaveBeenCalledWith(mockCtx, ['admin'], SESSION_ID, validBody);
  });

  it('rejects an empty parts list (400)', async () => {
    const res = await callPost({ parts: [] });
    expect(res.status).toBe(400);
    expect(completeMultipartUpload).not.toHaveBeenCalled();
  });

  it('rejects unknown fields (.strict) with 400', async () => {
    const res = await callPost({ ...validBody, bogus: true });
    expect(res.status).toBe(400);
  });

  it('rejects invalid JSON with 400', async () => {
    const { POST } = await import('./route');
    const req = new NextRequest(`http://localhost/api/library/upload/multipart/${SESSION_ID}/complete`, {
      method: 'POST', body: '{bad', headers: { 'content-type': 'application/json' },
    });
    expect((await POST(req, { params })).status).toBe(400);
  });

  it('maps a service ValidationError to 400 (session not active)', async () => {
    const { ValidationError } = await import('@/server/http/errors');
    completeMultipartUpload.mockRejectedValueOnce(new ValidationError({ session: ['x'] }));
    expect((await callPost(validBody)).status).toBe(400);
  });
});
