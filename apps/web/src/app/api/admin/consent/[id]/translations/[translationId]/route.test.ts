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

const setDefaultTranslationService = vi.fn();
const deleteTranslationService = vi.fn();
vi.mock('@/server/services/consent.service', () => ({
  setDefaultTranslationService: (...a: unknown[]) => setDefaultTranslationService(...a),
  deleteTranslationService: (...a: unknown[]) => deleteTranslationService(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const TID = '22222222-2222-2222-2222-222222222222';
const params = Promise.resolve({ id: ID, translationId: TID });
const url = `http://localhost/api/admin/consent/${ID}/translations/${TID}`;

async function callPatch(): Promise<Response> {
  const { PATCH } = await import('./route');
  return PATCH(new NextRequest(url, { method: 'PATCH' }), { params });
}
async function callDelete(): Promise<Response> {
  const { DELETE } = await import('./route');
  return DELETE(new NextRequest(url, { method: 'DELETE' }), { params });
}

describe('PATCH/DELETE /api/admin/consent/[id]/translations/[translationId]', () => {
  beforeEach(() => {
    setDefaultTranslationService.mockReset();
    deleteTranslationService.mockReset();
  });

  it('PATCH sets the default translation and returns 200', async () => {
    setDefaultTranslationService.mockResolvedValue({ id: TID, defaultLang: true });
    const res = await callPatch();
    expect(res.status).toBe(200);
    expect(setDefaultTranslationService).toHaveBeenCalledWith(mockCtx, ID, TID);
  });

  it('PATCH maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    setDefaultTranslationService.mockRejectedValueOnce(new NotFoundError('translation'));
    expect((await callPatch()).status).toBe(404);
  });

  it('DELETE removes the translation and returns ok', async () => {
    deleteTranslationService.mockResolvedValue(undefined);
    const res = await callDelete();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(deleteTranslationService).toHaveBeenCalledWith(mockCtx, ID, TID);
  });

  it('DELETE maps a service ConflictError to 409 (cannot delete default)', async () => {
    const { ConflictError } = await import('@/server/http/errors');
    deleteTranslationService.mockRejectedValueOnce(new ConflictError('default_translation'));
    expect((await callDelete()).status).toBe(409);
  });
});
