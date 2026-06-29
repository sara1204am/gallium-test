import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger } as unknown as RequestContext;

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

vi.mock('@/server/http/with-auth', () => {
  // biome-ignore lint/suspicious/noExplicitAny: test harness passthrough mirroring the wrapper's generic signature.
  const withAuth = (handler: any) => async (req: any, routeCtx?: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError, ValidationError } = await import('@/server/http/errors');
    const { ZodError } = await import('zod');
    const claims = { sub: 'user-1', email: 'staff@example.com', roles: ['super_admin'], officeIds: ['office-1'] };
    try {
      const params = routeCtx?.params ? await routeCtx.params : {};
      return await handler({ req, ctx: mockCtx, claims, params });
    } catch (e) {
      if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { withAuth, requireAuth: vi.fn() };
});

const uploadSystemAsset = vi.fn();
const deleteSystemAsset = vi.fn();
vi.mock('@/server/system-settings/upload', () => ({
  uploadSystemAsset: (...a: unknown[]) => uploadSystemAsset(...a),
  deleteSystemAsset: (...a: unknown[]) => deleteSystemAsset(...a),
}));

const enqueueFaviconResize = vi.fn();
vi.mock('@/server/queues/system-settings.queue', () => ({
  enqueueFaviconResize: (...a: unknown[]) => enqueueFaviconResize(...a),
}));

const getRuntimeValue = vi.fn();
vi.mock('@/server/system-settings/runtime', () => ({
  getRuntimeValue: (...a: unknown[]) => getRuntimeValue(...a),
}));

async function callPost(form: FormData): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/admin/system-settings/upload', { method: 'POST', body: form });
  return POST(req, { params: Promise.resolve({}) });
}
async function callDelete(qs = ''): Promise<Response> {
  const { DELETE } = await import('./route');
  const req = new NextRequest(`http://localhost/api/admin/system-settings/upload${qs}`, { method: 'DELETE' });
  return DELETE(req, { params: Promise.resolve({}) });
}

describe('POST/DELETE /api/admin/system-settings/upload', () => {
  beforeEach(() => {
    uploadSystemAsset.mockReset();
    deleteSystemAsset.mockReset();
    enqueueFaviconResize.mockReset();
    getRuntimeValue.mockReset().mockResolvedValue(5);
  });

  it('POST uploads a logo and returns the result (200) without enqueuing a resize', async () => {
    uploadSystemAsset.mockResolvedValue({ key: 'branding/logoH.png' });
    const form = new FormData();
    form.set('field', 'logoH');
    form.set('file', new File([new Uint8Array([1, 2, 3])], 'logo.png', { type: 'image/png' }));
    const res = await callPost(form);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ key: 'branding/logoH.png' });
    // 5 MB from runtime → bytes.
    expect(uploadSystemAsset).toHaveBeenCalledWith('logoH', 'logo.png', expect.any(Buffer), 'image/png', 5 * 1024 * 1024);
    expect(enqueueFaviconResize).not.toHaveBeenCalled();
  });

  it('POST enqueues a favicon resize when field=favicon', async () => {
    uploadSystemAsset.mockResolvedValue({ key: 'branding/favicon.ico' });
    const form = new FormData();
    form.set('field', 'favicon');
    form.set('file', new File([new Uint8Array([1])], 'fav.ico', { type: 'image/x-icon' }));
    await callPost(form);
    expect(enqueueFaviconResize).toHaveBeenCalledWith('branding/favicon.ico', 'user-1');
  });

  it('POST rejects an invalid field enum with 400', async () => {
    const form = new FormData();
    form.set('field', 'bogus');
    form.set('file', new File([new Uint8Array([1])], 'x.png', { type: 'image/png' }));
    const res = await callPost(form);
    expect(res.status).toBe(400);
    expect(uploadSystemAsset).not.toHaveBeenCalled();
  });

  it('POST rejects a missing file with 400', async () => {
    const form = new FormData();
    form.set('field', 'logoH');
    const res = await callPost(form);
    expect(res.status).toBe(400);
    expect(uploadSystemAsset).not.toHaveBeenCalled();
  });

  it('DELETE removes the asset by key (200)', async () => {
    deleteSystemAsset.mockResolvedValue(undefined);
    const res = await callDelete('?key=branding/logoH.png');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(deleteSystemAsset).toHaveBeenCalledWith('branding/logoH.png');
  });

  it('DELETE rejects a missing key with 400', async () => {
    const res = await callDelete();
    expect(res.status).toBe(400);
    expect(deleteSystemAsset).not.toHaveBeenCalled();
  });
});
