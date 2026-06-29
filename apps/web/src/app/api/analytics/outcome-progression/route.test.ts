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
  return { requireAuth, withAuth };
});

const outcomeProgression = vi.fn();
vi.mock('@/server/services/analytics.service', () => ({
  outcomeProgression: (...a: unknown[]) => outcomeProgression(...a),
}));

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/analytics/outcome-progression${qs}`), { params: Promise.resolve({}) });
}

describe('GET /api/analytics/outcome-progression', () => {
  beforeEach(() => {
    outcomeProgression.mockReset();
  });

  it('returns the progression series (200) for the requested indicator', async () => {
    outcomeProgression.mockResolvedValue({ points: [] });
    const res = await callGet('?indicatorId=ind-1');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ points: [] });
    expect(outcomeProgression).toHaveBeenCalledWith(mockCtx, 'ind-1');
  });

  it('returns 400 when indicatorId is missing (ValidationError)', async () => {
    const res = await callGet();
    expect(res.status).toBe(400);
    expect(outcomeProgression).not.toHaveBeenCalled();
  });

  it('rejects an unknown query param (.strict) with 400', async () => {
    const res = await callGet('?bogus=1');
    expect(res.status).toBe(400);
    expect(outcomeProgression).not.toHaveBeenCalled();
  });

  it('maps a thrown service error to 500', async () => {
    outcomeProgression.mockRejectedValueOnce(new Error('boom'));
    expect((await callGet('?indicatorId=ind-1')).status).toBe(500);
  });
});
