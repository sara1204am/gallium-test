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

const createDashboard = vi.fn();
const listDashboards = vi.fn();
vi.mock('@/server/services/dashboard.service', () => ({
  createDashboard: (...a: unknown[]) => createDashboard(...a),
  listDashboards: (...a: unknown[]) => listDashboards(...a),
}));

function callGet(): Promise<Response> {
  return import('./route').then(({ GET }) =>
    GET(new NextRequest('http://localhost/api/dashboards'), { params: Promise.resolve({}) }),
  );
}
function callPost(body: unknown): Promise<Response> {
  return import('./route').then(({ POST }) =>
    POST(new NextRequest('http://localhost/api/dashboards', {
      method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
    }), { params: Promise.resolve({}) }),
  );
}

describe('/api/dashboards', () => {
  beforeEach(() => {
    createDashboard.mockReset();
    listDashboards.mockReset();
  });

  it('GET lists dashboards (200)', async () => {
    listDashboards.mockResolvedValue([{ id: 'd1' }]);
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ dashboards: [{ id: 'd1' }] });
  });

  it('POST creates a dashboard (201)', async () => {
    createDashboard.mockResolvedValue({ id: 'd2' });
    const res = await callPost({ name: 'Ops', template: 'operations' });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ dashboard: { id: 'd2' } });
  });

  it('POST 400 on a missing name', async () => {
    const res = await callPost({ template: 'blank' });
    expect(res.status).toBe(400);
    expect(createDashboard).not.toHaveBeenCalled();
  });
});
