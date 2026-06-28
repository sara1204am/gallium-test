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
vi.mock('@/server/storage', () => ({ storage: { exists: (...a: unknown[]) => exists(...a) } }));
const getUploadedFileOwner = vi.fn();
vi.mock('@/server/services/form-engine/authoring.service', () => ({
  getUploadedFileOwner: (...a: unknown[]) => getUploadedFileOwner(...a),
}));

const KEY = 'form-engine/uploads/abc-resume.pdf';
const params = Promise.resolve({ fileId: encodeURIComponent(KEY) });
async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest('http://localhost/api/form-engine/files/x/meta'), { params });
}

describe('GET /api/form-engine/files/[fileId]/meta', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    exists.mockReset();
    getUploadedFileOwner.mockReset();
  });

  it('returns metadata from the owning row (200)', async () => {
    exists.mockResolvedValue(true);
    getUploadedFileOwner.mockResolvedValue({ fileName: 'Resume.pdf', fileSize: 1024, fileType: 'application/pdf' });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ key: KEY, name: 'Resume.pdf', size: 1024, mime: 'application/pdf' });
  });

  it('falls back to the key segment name when no owner row exists', async () => {
    exists.mockResolvedValue(true);
    getUploadedFileOwner.mockResolvedValue(null);
    const res = await callGet();
    expect(await res.json()).toEqual({ key: KEY, name: 'resume.pdf', size: null, mime: null });
  });

  it('404 when the object does not exist', async () => {
    exists.mockResolvedValue(false);
    expect((await callGet()).status).toBe(404);
  });

  it('403 when Casbin denies read', async () => {
    enforce.mockResolvedValue(false);
    expect((await callGet()).status).toBe(403);
  });
});
