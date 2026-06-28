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
  return { requireAuth, withAuth, assertSyncV2: vi.fn(() => null) };
});

const catalogTranslateField = vi.fn();
vi.mock('@/server/services/catalog-ai.service', () => ({
  catalogTranslateField: (...a: unknown[]) => catalogTranslateField(...a),
}));

const validBody = { field: 'name', sourceLang: 'en', text: 'hello', targetLocales: ['es'] };

async function callPost(body: unknown, raw = false): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/ai/catalog-translate', {
    method: 'POST', body: raw ? (body as string) : JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('POST /api/ai/catalog-translate', () => {
  beforeEach(() => catalogTranslateField.mockReset());

  it('returns the translations (200)', async () => {
    catalogTranslateField.mockResolvedValue({ es: 'hola' });
    const res = await callPost(validBody);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ translations: { es: 'hola' } });
    expect(catalogTranslateField).toHaveBeenCalledWith(mockCtx, expect.objectContaining({ field: 'name' }));
  });

  it('returns 400 on invalid JSON', async () => {
    const res = await callPost('{not json', true);
    expect(res.status).toBe(400);
    expect(catalogTranslateField).not.toHaveBeenCalled();
  });

  it('rejects an invalid body with 400', async () => {
    const res = await callPost({ field: 'bogus', sourceLang: 'en', text: 'x', targetLocales: ['es'] });
    expect(res.status).toBe(400);
    expect(catalogTranslateField).not.toHaveBeenCalled();
  });
});
