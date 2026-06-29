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

const resolveWidgetData = vi.fn();
vi.mock('@/server/services/widget-data.service', () => ({
  resolveWidgetData: (...a: unknown[]) => resolveWidgetData(...a),
}));

function callPost(body: unknown): Promise<Response> {
  return import('./route').then(({ POST }) =>
    POST(new NextRequest('http://localhost/api/dashboards/widget-data', {
      method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
    }), { params: Promise.resolve({}) }),
  );
}

describe('POST /api/dashboards/widget-data', () => {
  beforeEach(() => resolveWidgetData.mockReset());

  it('resolves widget data (200)', async () => {
    resolveWidgetData.mockResolvedValue({ value: 42 });
    const res = await callPost({ source: 'kpi.beneficiaries' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: { value: 42 } });
    expect(resolveWidgetData).toHaveBeenCalledWith(mockCtx, 'kpi.beneficiaries', undefined);
  });

  it('400 on an unknown source', async () => {
    const res = await callPost({ source: 'kpi.bogus' });
    expect(res.status).toBe(400);
    expect(resolveWidgetData).not.toHaveBeenCalled();
  });
});
