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

const enforce = vi.fn();
vi.mock('@/server/auth/acl', () => ({ enforce: (...a: unknown[]) => enforce(...a) }));

const repo = {
  countByStatus: vi.fn(),
  countByPriority: vi.fn(),
  countResolvedSince: vi.fn(),
  getTrendByWeek: vi.fn(),
  getTopRoutes: vi.fn(),
  getAnalyticsCache: vi.fn(),
  setAnalyticsCache: vi.fn(),
};
vi.mock('@/server/repositories/bug-report.repository', () => ({
  countByStatus: (...a: unknown[]) => repo.countByStatus(...a),
  countByPriority: (...a: unknown[]) => repo.countByPriority(...a),
  countResolvedSince: (...a: unknown[]) => repo.countResolvedSince(...a),
  getTrendByWeek: (...a: unknown[]) => repo.getTrendByWeek(...a),
  getTopRoutes: (...a: unknown[]) => repo.getTopRoutes(...a),
  getAnalyticsCache: (...a: unknown[]) => repo.getAnalyticsCache(...a),
  setAnalyticsCache: (...a: unknown[]) => repo.setAnalyticsCache(...a),
}));

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest('http://localhost/api/admin/bug-reports/analytics'), {
    params: Promise.resolve({}),
  });
}

describe('GET /api/admin/bug-reports/analytics', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    for (const fn of Object.values(repo)) fn.mockReset();
  });

  it('returns the cached payload when present (200, cached:true)', async () => {
    repo.getAnalyticsCache.mockResolvedValue({ data: { kpis: { total: 5 } } });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ kpis: { total: 5 }, cached: true });
    expect(repo.setAnalyticsCache).not.toHaveBeenCalled();
  });

  it('computes + caches the payload when no cache (200, cached:false)', async () => {
    repo.getAnalyticsCache.mockResolvedValue(null);
    repo.countByStatus.mockResolvedValue({ open: 3, in_progress: 1 });
    repo.countByPriority.mockResolvedValue({ P1: 2 });
    repo.countResolvedSince.mockResolvedValue(4);
    repo.getTrendByWeek.mockResolvedValue([{ week: 'w1', count: 2 }]);
    repo.getTopRoutes.mockResolvedValue([{ pageUrl: '/x', count: 1 }]);
    repo.setAnalyticsCache.mockResolvedValue(undefined);
    const res = await callGet();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.cached).toBe(false);
    expect(body.kpis).toEqual({ total: 4, open: 3, inProgress: 1, resolvedThisWeek: 4 });
    expect(repo.setAnalyticsCache).toHaveBeenCalled();
  });

  it('returns 403 when the ACL denies bug-report read', async () => {
    enforce.mockResolvedValue(false);
    const res = await callGet();
    expect(res.status).toBe(403);
    expect(repo.getAnalyticsCache).not.toHaveBeenCalled();
  });
});
