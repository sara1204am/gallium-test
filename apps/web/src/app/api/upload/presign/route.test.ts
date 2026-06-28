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

const presign = vi.fn();
vi.mock('@/server/services/upload.service', () => ({
  presign: (...a: unknown[]) => presign(...a),
}));

function callPost(body: unknown): Promise<Response> {
  return import('./route').then(({ POST }) =>
    POST(new NextRequest('http://localhost/api/upload/presign', {
      method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
    }), { params: Promise.resolve({}) }),
  );
}

const goodBody = {
  entityType: 'dms',
  entityId: 'd1',
  fileName: 'report.pdf',
  fileMime: 'application/pdf',
  fileSize: 1024,
};

describe('POST /api/upload/presign', () => {
  beforeEach(() => presign.mockReset());

  it('mints a presigned target (200)', async () => {
    presign.mockResolvedValue({ key: 'k', url: 'u', method: 'PUT', headers: {}, expiresAt: 'x', multipart: false });
    const res = await callPost(goodBody);
    expect(res.status).toBe(200);
    expect((await res.json()).key).toBe('k');
  });

  it('400 on an invalid entityType', async () => {
    const res = await callPost({ ...goodBody, entityType: 'nope' });
    expect(res.status).toBe(400);
    expect(presign).not.toHaveBeenCalled();
  });
});
