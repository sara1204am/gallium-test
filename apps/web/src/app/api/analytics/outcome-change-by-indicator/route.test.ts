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

const outcomeChangeByIndicator = vi.fn();
vi.mock('@/server/services/analytics.service', () => ({
  outcomeChangeByIndicator: (...a: unknown[]) => outcomeChangeByIndicator(...a),
}));

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest('http://localhost/api/analytics/outcome-change-by-indicator'), { params: Promise.resolve({}) });
}

describe('GET /api/analytics/outcome-change-by-indicator', () => {
  beforeEach(() => {
    outcomeChangeByIndicator.mockReset();
  });

  it('returns the analytics payload (200)', async () => {
    outcomeChangeByIndicator.mockResolvedValue({ rows: [] });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ rows: [] });
    expect(outcomeChangeByIndicator).toHaveBeenCalledWith(mockCtx);
  });

  it('maps a thrown service error to 500', async () => {
    outcomeChangeByIndicator.mockRejectedValueOnce(new Error('boom'));
    expect((await callGet()).status).toBe(500);
  });
});
