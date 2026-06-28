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

const getUserAiSettings = vi.fn();
const saveUserAiSettings = vi.fn();
vi.mock('@/server/ai/user-settings', () => ({
  getUserAiSettings: (...a: unknown[]) => getUserAiSettings(...a),
  saveUserAiSettings: (...a: unknown[]) => saveUserAiSettings(...a),
}));

const featuresEnabled = {
  navigation: true, search: true, help: true,
  prefillBeneficiary: false, prefillAlert: false, voice: false,
};
const validPut = {
  featuresEnabled,
  feedbackOptIn: true,
  memoryOptIn: false,
  historyOptIn: true,
};

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest('http://localhost/api/ai/settings'), { params: Promise.resolve({}) });
}
async function callPut(body: unknown): Promise<Response> {
  const { PUT } = await import('./route');
  const req = new NextRequest('http://localhost/api/ai/settings', {
    method: 'PUT', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PUT(req, { params: Promise.resolve({}) });
}

describe('GET/PUT /api/ai/settings', () => {
  beforeEach(() => {
    getUserAiSettings.mockReset();
    saveUserAiSettings.mockReset();
  });

  it('GET returns the current user settings (200)', async () => {
    getUserAiSettings.mockResolvedValue({ model: 'gpt', featuresEnabled });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ model: 'gpt', featuresEnabled });
    expect(getUserAiSettings).toHaveBeenCalledWith(mockCtx.prisma, 'user-1');
  });

  it('PUT upserts and returns the saved settings (200)', async () => {
    saveUserAiSettings.mockResolvedValue({ ok: true });
    const res = await callPut(validPut);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(saveUserAiSettings).toHaveBeenCalledWith(mockCtx.prisma, 'user-1', expect.objectContaining({ feedbackOptIn: true }));
  });

  it('PUT rejects an invalid body with 400', async () => {
    const res = await callPut({ featuresEnabled });
    expect(res.status).toBe(400);
    expect(saveUserAiSettings).not.toHaveBeenCalled();
  });
});
