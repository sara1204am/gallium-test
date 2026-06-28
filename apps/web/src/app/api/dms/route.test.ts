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

// The list GET is wrapped by the shared list-handler (tested in the toolkit).
vi.mock('@/server/http/list-handler', () => ({
  withListHandler: () => async () => Response.json({ rows: [], nextCursor: null, total: 0 }),
}));

const initUpload = vi.fn();
const listDmsService = vi.fn();
vi.mock('@/server/services/dms.service', () => ({
  initUpload: (...a: unknown[]) => initUpload(...a),
  listDmsService: (...a: unknown[]) => listDmsService(...a),
}));

const validBody = {
  name: 'Passport scan',
  fileName: 'passport.pdf',
  fileMime: 'application/pdf',
  fileSize: 1024,
};

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/dms', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('POST /api/dms', () => {
  beforeEach(() => {
    initUpload.mockReset();
  });

  it('inits an upload and returns 200', async () => {
    initUpload.mockResolvedValue({ id: 'dms-1', presignedUrl: 'https://minio/put' });
    const res = await callPost(validBody);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: 'dms-1', presignedUrl: 'https://minio/put' });
    expect(initUpload).toHaveBeenCalledWith(mockCtx, ['admin'], 'user-1', expect.objectContaining({ name: 'Passport scan' }));
  });

  it('rejects unknown fields (.strict) with 400', async () => {
    const res = await callPost({ ...validBody, role: 'admin' });
    expect(res.status).toBe(400);
    expect(initUpload).not.toHaveBeenCalled();
  });

  it('maps a service ForbiddenError to 403', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    initUpload.mockRejectedValue(new ForbiddenError('forbidden'));
    expect((await callPost(validBody)).status).toBe(403);
  });
});
