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

const enforce = vi.fn();
vi.mock('@/server/auth/acl', () => ({ enforce: (...a: unknown[]) => enforce(...a) }));

const getFormAnalytics = vi.fn();
vi.mock('@/server/services/form-engine/analytics.service', () => ({
  getFormAnalytics: (...a: unknown[]) => getFormAnalytics(...a),
}));

const FORM_ID = 'form-1';
const params = Promise.resolve({ formId: FORM_ID });
async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/form-engine/analytics/${FORM_ID}`), { params });
}

describe('GET /api/form-engine/analytics/[formId]', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    getFormAnalytics.mockReset();
  });

  it('returns the analytics payload (200)', async () => {
    getFormAnalytics.mockResolvedValue({ total: 42 });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ total: 42 });
    expect(getFormAnalytics).toHaveBeenCalledWith(mockCtx, FORM_ID);
  });

  it('maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    getFormAnalytics.mockRejectedValueOnce(new NotFoundError('form'));
    expect((await callGet()).status).toBe(404);
  });

  it('returns 403 when Casbin denies read', async () => {
    enforce.mockResolvedValueOnce(false);
    expect((await callGet()).status).toBe(403);
    expect(getFormAnalytics).not.toHaveBeenCalled();
  });
});
