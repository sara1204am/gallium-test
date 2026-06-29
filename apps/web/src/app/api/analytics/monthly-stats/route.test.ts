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

const monthlyStats = vi.fn();
vi.mock('@/server/services/analytics.service', () => ({
  monthlyStats: (...a: unknown[]) => monthlyStats(...a),
}));

function callGet(qs: string): Promise<Response> {
  return import('./route').then(({ GET }) =>
    GET(new NextRequest(`http://localhost/api/analytics/monthly-stats${qs}`), { params: Promise.resolve({}) }),
  );
}

describe('GET /api/analytics/monthly-stats', () => {
  beforeEach(() => monthlyStats.mockReset());

  it('returns stats for the given year/month (200)', async () => {
    monthlyStats.mockResolvedValue({ total: 5 });
    const res = await callGet('?year=2026&monthNum=6');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ total: 5 });
    expect(monthlyStats).toHaveBeenCalledWith(mockCtx, { year: 2026, month: 6 });
  });

  it('400 on an out-of-range monthNum', async () => {
    const res = await callGet('?monthNum=13');
    expect(res.status).toBe(400);
    expect(monthlyStats).not.toHaveBeenCalled();
  });
});
