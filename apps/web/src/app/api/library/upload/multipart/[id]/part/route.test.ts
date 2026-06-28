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

const presignPart = vi.fn();
vi.mock('@/server/services/library.service', () => ({
  presignPart: (...a: unknown[]) => presignPart(...a),
}));

const SESSION_ID = '11111111-1111-1111-1111-111111111111';
const params = Promise.resolve({ id: SESSION_ID });

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/library/upload/multipart/${SESSION_ID}/part`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params });
}

describe('POST /api/library/upload/multipart/[id]/part', () => {
  beforeEach(() => {
    presignPart.mockReset();
  });

  it('returns a presigned part URL (200)', async () => {
    presignPart.mockResolvedValue({ partNumber: 1, uploadUrl: 'https://minio/part-1' });
    const res = await callPost({ partNumber: 1 });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ partNumber: 1, uploadUrl: 'https://minio/part-1' });
    expect(presignPart).toHaveBeenCalledWith(mockCtx, ['admin'], SESSION_ID, { partNumber: 1 });
  });

  it('rejects a missing partNumber (400)', async () => {
    const res = await callPost({});
    expect(res.status).toBe(400);
    expect(presignPart).not.toHaveBeenCalled();
  });

  it('rejects unknown fields (.strict) with 400', async () => {
    const res = await callPost({ partNumber: 1, bogus: true });
    expect(res.status).toBe(400);
  });

  it('maps a service ForbiddenError to 403 (session ownership)', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    presignPart.mockRejectedValueOnce(new ForbiddenError('session_forbidden'));
    expect((await callPost({ partNumber: 1 })).status).toBe(403);
  });
});
