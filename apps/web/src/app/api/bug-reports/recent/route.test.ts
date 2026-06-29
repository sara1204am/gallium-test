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

const getRecentByUserAndPageService = vi.fn();
vi.mock('@/server/services/bug-report.service', () => ({
  getRecentByUserAndPageService: (...a: unknown[]) => getRecentByUserAndPageService(...a),
}));

function callGet(qs: string): Promise<Response> {
  return import('./route').then(({ GET }) =>
    GET(new NextRequest(`http://localhost/api/bug-reports/recent${qs}`), { params: Promise.resolve({}) }),
  );
}

describe('GET /api/bug-reports/recent', () => {
  beforeEach(() => getRecentByUserAndPageService.mockReset());

  it('returns recent reports for the page (200)', async () => {
    getRecentByUserAndPageService.mockResolvedValue([{ id: 'b1' }]);
    const res = await callGet('?pageUrl=/x&hours=12');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([{ id: 'b1' }]);
    expect(getRecentByUserAndPageService).toHaveBeenCalledWith(mockCtx, 'user-1', '/x', 12);
  });

  it('400 on a missing pageUrl', async () => {
    const res = await callGet('?hours=12');
    expect(res.status).toBe(400);
    expect(getRecentByUserAndPageService).not.toHaveBeenCalled();
  });
});
