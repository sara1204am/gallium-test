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

const getServiceService = vi.fn();
const updateServiceService = vi.fn();
const deleteServiceService = vi.fn();
vi.mock('@/server/services/service.service', () => ({
  getServiceService: (...a: unknown[]) => getServiceService(...a),
  updateServiceService: (...a: unknown[]) => updateServiceService(...a),
  deleteServiceService: (...a: unknown[]) => deleteServiceService(...a),
}));

const ID = 'svc-1';
const params = Promise.resolve({ id: ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/admin/services/${ID}`), { params });
}
async function callPut(body: unknown): Promise<Response> {
  const { PUT } = await import('./route');
  const req = new NextRequest(`http://localhost/api/admin/services/${ID}`, {
    method: 'PUT', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PUT(req, { params });
}
async function callDelete(): Promise<Response> {
  const { DELETE } = await import('./route');
  return DELETE(new NextRequest(`http://localhost/api/admin/services/${ID}`, { method: 'DELETE' }), { params });
}

describe('GET/PUT/DELETE /api/admin/services/[id]', () => {
  beforeEach(() => {
    getServiceService.mockReset();
    updateServiceService.mockReset();
    deleteServiceService.mockReset();
  });

  it('GET returns the service (200)', async () => {
    getServiceService.mockResolvedValue({ id: ID });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(getServiceService).toHaveBeenCalledWith(mockCtx, ID);
  });

  it('GET maps NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    getServiceService.mockRejectedValue(new NotFoundError('service'));
    expect((await callGet()).status).toBe(404);
  });

  it('PUT updates and returns 200', async () => {
    updateServiceService.mockResolvedValue({ id: ID, name: 'X' });
    const res = await callPut({ name: 'X' });
    expect(res.status).toBe(200);
    expect(updateServiceService).toHaveBeenCalledWith(mockCtx, ID, { name: 'X' });
  });

  it('PUT rejects an immutable code field with 400 (.strict)', async () => {
    const res = await callPut({ code: 'NOPE' });
    expect(res.status).toBe(400);
    expect(updateServiceService).not.toHaveBeenCalled();
  });

  it('DELETE returns { ok: true }', async () => {
    deleteServiceService.mockResolvedValue(undefined);
    const res = await callDelete();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it('DELETE maps ConflictError to 409', async () => {
    const { ConflictError } = await import('@/server/http/errors');
    deleteServiceService.mockRejectedValue(new ConflictError('in_use'));
    expect((await callDelete()).status).toBe(409);
  });
});
