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
  return { requireAuth, withAuth, assertSyncV2: vi.fn(() => null) };
});

const coverageByLanguage = vi.fn();
const add = vi.fn();
vi.mock('@/server/services/translations/languages.service', () => ({
  LanguagesService: vi.fn().mockImplementation(() => ({ coverageByLanguage, add })),
}));

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest('http://localhost/api/translations/languages'), { params: Promise.resolve({}) });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/translations/languages', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('GET/POST /api/translations/languages', () => {
  beforeEach(() => {
    coverageByLanguage.mockReset();
    add.mockReset();
  });

  it('GET returns coverage stats (200)', async () => {
    coverageByLanguage.mockResolvedValue([{ code: 'en', coverage: 1 }]);
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ languages: [{ code: 'en', coverage: 1 }] });
  });

  it('POST adds a language (201)', async () => {
    add.mockResolvedValue({ code: 'de' });
    const res = await callPost({ code: 'de', name: 'German' });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ code: 'de' });
  });

  it('POST rejects an invalid body with 400', async () => {
    const res = await callPost({ code: 'de' });
    expect(res.status).toBe(400);
    expect(add).not.toHaveBeenCalled();
  });
});
