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

const getDashboard = vi.fn();
const updateDashboard = vi.fn();
const deleteDashboard = vi.fn();
vi.mock('@/server/services/dashboard.service', () => ({
  getDashboard: (...a: unknown[]) => getDashboard(...a),
  updateDashboard: (...a: unknown[]) => updateDashboard(...a),
  deleteDashboard: (...a: unknown[]) => deleteDashboard(...a),
}));

const ID = 'dash-1';
const params = Promise.resolve({ id: ID });

function callGet(): Promise<Response> {
  return import('./route').then(({ GET }) =>
    GET(new NextRequest(`http://localhost/api/dashboards/${ID}`), { params }),
  );
}
function callPatch(body: unknown): Promise<Response> {
  return import('./route').then(({ PATCH }) =>
    PATCH(new NextRequest(`http://localhost/api/dashboards/${ID}`, {
      method: 'PATCH', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
    }), { params }),
  );
}
function callDelete(): Promise<Response> {
  return import('./route').then(({ DELETE }) =>
    DELETE(new NextRequest(`http://localhost/api/dashboards/${ID}`, { method: 'DELETE' }), { params }),
  );
}

describe('GET/PATCH/DELETE /api/dashboards/[id]', () => {
  beforeEach(() => {
    getDashboard.mockReset();
    updateDashboard.mockReset();
    deleteDashboard.mockReset();
  });

  it('GET returns the dashboard (200)', async () => {
    getDashboard.mockResolvedValue({ id: ID });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ dashboard: { id: ID } });
  });

  it('GET maps NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    getDashboard.mockRejectedValue(new NotFoundError('dashboard'));
    expect((await callGet()).status).toBe(404);
  });

  it('PATCH updates and returns 200', async () => {
    updateDashboard.mockResolvedValue({ id: ID, name: 'Renamed' });
    const res = await callPatch({ name: 'Renamed' });
    expect(res.status).toBe(200);
    expect(updateDashboard).toHaveBeenCalledWith(mockCtx, 'user-1', ID, { name: 'Renamed' });
  });

  it('PATCH rejects unknown fields with 400', async () => {
    const res = await callPatch({ bogus: 1 });
    expect(res.status).toBe(400);
    expect(updateDashboard).not.toHaveBeenCalled();
  });

  it('DELETE removes and returns the result', async () => {
    deleteDashboard.mockResolvedValue({ ok: true });
    const res = await callDelete();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it('DELETE maps a ForbiddenError (default dashboard) to 403', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    deleteDashboard.mockRejectedValue(new ForbiddenError('cannot_delete_default'));
    expect((await callDelete()).status).toBe(403);
  });
});
