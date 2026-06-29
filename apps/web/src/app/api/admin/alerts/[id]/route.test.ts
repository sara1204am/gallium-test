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

const enforce = vi.fn();
vi.mock('@/server/auth/acl', () => ({ enforce: (...a: unknown[]) => enforce(...a) }));

const getAlertService = vi.fn();
const updateAlertService = vi.fn();
const deleteAlertService = vi.fn();
vi.mock('@/server/services/alert.service', () => ({
  getAlertService: (...a: unknown[]) => getAlertService(...a),
  updateAlertService: (...a: unknown[]) => updateAlertService(...a),
  deleteAlertService: (...a: unknown[]) => deleteAlertService(...a),
}));

const ID = 'alert-1';
const params = Promise.resolve({ id: ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/admin/alerts/${ID}`), { params });
}
async function callPatch(body: unknown): Promise<Response> {
  const { PATCH } = await import('./route');
  const req = new NextRequest(`http://localhost/api/admin/alerts/${ID}`, {
    method: 'PATCH', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PATCH(req, { params });
}
async function callDelete(): Promise<Response> {
  const { DELETE } = await import('./route');
  return DELETE(new NextRequest(`http://localhost/api/admin/alerts/${ID}`, { method: 'DELETE' }), { params });
}

describe('GET/PATCH/DELETE /api/admin/alerts/[id]', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    getAlertService.mockReset();
    updateAlertService.mockReset();
    deleteAlertService.mockReset();
  });

  it('GET returns the alert (200)', async () => {
    getAlertService.mockResolvedValue({ id: ID, title: 'Hi' });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: ID, title: 'Hi' });
    expect(getAlertService).toHaveBeenCalledWith(mockCtx, ID);
  });

  it('GET returns 403 when ACL denies read', async () => {
    enforce.mockResolvedValue(false);
    expect((await callGet()).status).toBe(403);
    expect(getAlertService).not.toHaveBeenCalled();
  });

  it('PATCH updates and returns 200', async () => {
    updateAlertService.mockResolvedValue({ id: ID, title: 'New' });
    const res = await callPatch({ title: 'New' });
    expect(res.status).toBe(200);
    expect(updateAlertService).toHaveBeenCalledWith(mockCtx, ID, { title: 'New' });
  });

  it('PATCH rejects unknown fields with 400', async () => {
    const res = await callPatch({ bogus: true });
    expect(res.status).toBe(400);
    expect(updateAlertService).not.toHaveBeenCalled();
  });

  it('DELETE removes and returns 200', async () => {
    deleteAlertService.mockResolvedValue({ ok: true });
    const res = await callDelete();
    expect(res.status).toBe(200);
    expect(deleteAlertService).toHaveBeenCalledWith(mockCtx, ID);
  });

  it('DELETE maps a thrown NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    deleteAlertService.mockRejectedValue(new NotFoundError('alert'));
    expect((await callDelete()).status).toBe(404);
  });
});
