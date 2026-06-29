import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'r', ip: '127.0.0.1', prisma: {}, redis: {}, user: { id: 'user-1' }, logger: mockLogger };

vi.mock('@/server/http/context', () => ({ buildContext: vi.fn(() => mockCtx), extractIp: vi.fn(() => '127.0.0.1') }));
vi.mock('@/server/http/with-auth', () => {
  const claims = { sub: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: ['o1'] };
  // biome-ignore lint/suspicious/noExplicitAny: test passthrough.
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

const exists = vi.fn();
const presign = vi.fn();
const del = vi.fn();
vi.mock('@/server/storage', () => ({
  storage: {
    exists: (...a: unknown[]) => exists(...a),
    presign: (...a: unknown[]) => presign(...a),
    delete: (...a: unknown[]) => del(...a),
  },
}));

const KEY = 'form-engine/uploads/abc-resume.pdf';
const params = Promise.resolve({ fileId: encodeURIComponent(KEY) });
async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest('http://localhost/api/form-engine/files/x'), { params });
}
async function callDelete(): Promise<Response> {
  const { DELETE } = await import('./route');
  return DELETE(new NextRequest('http://localhost/api/form-engine/files/x', { method: 'DELETE' }), { params });
}

describe('GET/DELETE /api/form-engine/files/[fileId]', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    exists.mockReset();
    presign.mockReset();
    del.mockReset();
  });

  it('GET redirects (302) to a presigned URL', async () => {
    exists.mockResolvedValue(true);
    presign.mockResolvedValue('https://minio/presigned-get');
    const res = await callGet();
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('https://minio/presigned-get');
  });

  it('GET 404 when the object is gone', async () => {
    exists.mockResolvedValue(false);
    expect((await callGet()).status).toBe(404);
  });

  it('DELETE removes the object (best-effort, 200)', async () => {
    del.mockResolvedValue(undefined);
    const res = await callDelete();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(del).toHaveBeenCalledWith(KEY);
  });

  it('DELETE returns 403 when Casbin denies author', async () => {
    enforce.mockResolvedValue(false);
    expect((await callDelete()).status).toBe(403);
    expect(del).not.toHaveBeenCalled();
  });
});
