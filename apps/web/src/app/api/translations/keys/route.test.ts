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

const list = vi.fn();
const create = vi.fn();
vi.mock('@/server/services/translations/keys.service', () => ({
  KeysService: vi.fn().mockImplementation(() => ({ list, create })),
}));

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/translations/keys?${qs}`), { params: Promise.resolve({}) });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/translations/keys', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('GET/POST /api/translations/keys', () => {
  beforeEach(() => {
    list.mockReset();
    create.mockReset();
  });

  it('GET lists keys (200)', async () => {
    list.mockResolvedValue({ items: [], total: 0 });
    const res = await callGet('page=1');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ items: [], total: 0 });
  });

  it('GET rejects an invalid query with 400', async () => {
    const res = await callGet('page=0');
    expect(res.status).toBe(400);
    expect(list).not.toHaveBeenCalled();
  });

  it('POST creates a key (201)', async () => {
    create.mockResolvedValue({ id: 'k1' });
    const res = await callPost({ keyPath: 'mod.key', values: { en: { value: 'Hi' } } });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: 'k1' });
  });

  it('POST rejects an invalid body with 400', async () => {
    const res = await callPost({ values: {} });
    expect(res.status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });
});
