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

const summary = vi.fn();
vi.mock('@/server/services/dms.service', () => ({
  summary: (...a: unknown[]) => summary(...a),
}));

async function call(): Promise<Response> {
  const { GET } = await import('./route');
  const req = new NextRequest('http://localhost/api/dms/summary');
  return GET(req, { params: Promise.resolve({}) });
}

describe('GET /api/dms/summary', () => {
  beforeEach(() => {
    summary.mockReset();
  });

  it('returns the service result (200)', async () => {
    summary.mockResolvedValue({ total: 5 });
    const res = await call();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ total: 5 });
    expect(summary).toHaveBeenCalledWith(mockCtx, ['admin']);
  });

  it('maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    summary.mockRejectedValueOnce(new NotFoundError('document'));
    expect((await call()).status).toBe(404);
  });

  it('maps a service ForbiddenError to 403 (ACL denial)', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    summary.mockRejectedValueOnce(new ForbiddenError('forbidden'));
    expect((await call()).status).toBe(403);
  });
});
