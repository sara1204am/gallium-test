import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

// ── harness mocks (mirrors app/api/**/route.test.ts) ──────────────────────────
const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const findUnique = vi.fn();
const update = vi.fn();
const mockCtx = {
  requestId: 'test-request-id',
  ip: '127.0.0.1',
  prisma: { translation_language: { findUnique, update } },
  redis: {},
  logger: mockLogger,
} as unknown as RequestContext;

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

// Route imports `prisma` directly for the GET read.
vi.mock('@/server/prisma', () => ({ prisma: { translation_language: { findUnique } } }));

const setActive = vi.fn();
const remove = vi.fn();
vi.mock('@/server/services/translations/languages.service', () => ({
  LanguagesService: vi.fn().mockImplementation(() => ({ setActive, remove })),
}));

const ID = 'es';
const params = Promise.resolve({ id: ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/translations/languages/${ID}`), { params });
}
async function callPatch(body: unknown): Promise<Response> {
  const { PATCH } = await import('./route');
  const req = new NextRequest(`http://localhost/api/translations/languages/${ID}`, {
    method: 'PATCH', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PATCH(req, { params });
}
async function callDelete(): Promise<Response> {
  const { DELETE } = await import('./route');
  return DELETE(new NextRequest(`http://localhost/api/translations/languages/${ID}`, { method: 'DELETE' }), { params });
}

describe('GET/PATCH/DELETE /api/translations/languages/[id]', () => {
  beforeEach(() => {
    findUnique.mockReset();
    update.mockReset();
    setActive.mockReset();
    remove.mockReset();
  });

  it('GET returns the language (200)', async () => {
    findUnique.mockResolvedValue({ id: ID, name: 'Spanish' });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: ID, name: 'Spanish' });
  });

  it('GET maps a missing language to 404', async () => {
    findUnique.mockResolvedValue(null);
    expect((await callGet()).status).toBe(404);
  });

  it('PATCH activates and returns the fresh row (200)', async () => {
    setActive.mockResolvedValue(undefined);
    findUnique.mockResolvedValue({ id: ID, isActive: true });
    const res = await callPatch({ isActive: true });
    expect(res.status).toBe(200);
    expect(setActive).toHaveBeenCalledWith(ID, true);
  });

  it('PATCH renames via prisma.update and returns 200', async () => {
    update.mockResolvedValue({ id: ID, name: 'Español' });
    findUnique.mockResolvedValue({ id: ID, name: 'Español' });
    const res = await callPatch({ name: 'Español' });
    expect(res.status).toBe(200);
    expect(update).toHaveBeenCalledWith({ where: { id: ID }, data: { name: 'Español' } });
  });

  it('PATCH rejects unknown fields (.strict) with 400', async () => {
    const res = await callPatch({ bogus: 1 });
    expect(res.status).toBe(400);
    expect(setActive).not.toHaveBeenCalled();
  });

  it('DELETE removes and returns ok', async () => {
    remove.mockResolvedValue(undefined);
    const res = await callDelete();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(remove).toHaveBeenCalledWith(ID);
  });

  it('DELETE maps a service ConflictError to 409 (base lang / has values)', async () => {
    const { ConflictError } = await import('@/server/http/errors');
    remove.mockRejectedValue(new ConflictError('language_in_use'));
    expect((await callDelete()).status).toBe(409);
  });
});
