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

const updateProfilePhoto = vi.fn();
const deleteProfilePhoto = vi.fn();
vi.mock('@/server/services/user-profile.service', () => ({
  updateProfilePhoto: (...a: unknown[]) => updateProfilePhoto(...a),
  deleteProfilePhoto: (...a: unknown[]) => deleteProfilePhoto(...a),
}));

function callPost(form: FormData | null): Promise<Response> {
  return import('./route').then(({ POST }) => {
    const req = form
      ? new NextRequest('http://localhost/api/user/profile/photo', { method: 'POST', body: form })
      : new NextRequest('http://localhost/api/user/profile/photo', { method: 'POST' });
    return POST(req, { params: Promise.resolve({}) });
  });
}
function callDelete(): Promise<Response> {
  return import('./route').then(({ DELETE }) =>
    DELETE(new NextRequest('http://localhost/api/user/profile/photo', { method: 'DELETE' }), { params: Promise.resolve({}) }),
  );
}

describe('/api/user/profile/photo', () => {
  beforeEach(() => {
    updateProfilePhoto.mockReset();
    deleteProfilePhoto.mockReset();
  });

  it('POST uploads a file and returns the image (200)', async () => {
    updateProfilePhoto.mockResolvedValue('https://cdn/photo.png');
    const form = new FormData();
    form.set('file', new File([new Uint8Array([1, 2, 3])], 'p.png', { type: 'image/png' }));
    const res = await callPost(form);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ profileImage: 'https://cdn/photo.png' });
  });

  it('POST 400 when no file is present', async () => {
    const res = await callPost(new FormData());
    expect(res.status).toBe(400);
    expect(updateProfilePhoto).not.toHaveBeenCalled();
  });

  it('DELETE removes the photo (200)', async () => {
    deleteProfilePhoto.mockResolvedValue(undefined);
    const res = await callDelete();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });
});
