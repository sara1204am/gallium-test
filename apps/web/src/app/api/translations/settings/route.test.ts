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

const get = vi.fn();
const update = vi.fn();
vi.mock('@/server/services/translations/settings.service', () => ({
  SettingsService: vi.fn().mockImplementation(() => ({ get, update })),
}));

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest('http://localhost/api/translations/settings'), { params: Promise.resolve({}) });
}
async function callPatch(body: unknown): Promise<Response> {
  const { PATCH } = await import('./route');
  const req = new NextRequest('http://localhost/api/translations/settings', {
    method: 'PATCH', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PATCH(req, { params: Promise.resolve({}) });
}

describe('GET/PATCH /api/translations/settings', () => {
  beforeEach(() => {
    get.mockReset();
    update.mockReset();
  });

  it('GET returns the settings singleton (200)', async () => {
    get.mockResolvedValue({ aiModel: 'gpt' });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ aiModel: 'gpt' });
  });

  it('PATCH updates settings (200)', async () => {
    update.mockResolvedValue({ aiModel: 'claude' });
    const res = await callPatch({ aiModel: 'claude' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ aiModel: 'claude' });
    expect(update).toHaveBeenCalledWith({ aiModel: 'claude' });
  });

  it('PATCH rejects an unknown field (.strict) with 400', async () => {
    const res = await callPatch({ bogus: 1 });
    expect(res.status).toBe(400);
    expect(update).not.toHaveBeenCalled();
  });
});
