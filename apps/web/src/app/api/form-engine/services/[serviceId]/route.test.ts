import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

// ── harness mocks (mirrors app/api/**/route.test.ts) ──────────────────────────
const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger } as unknown as RequestContext;

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

// withAuth passthrough mapping thrown typed errors like the real wrapper, and
// forwarding the resolved route params.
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

// Casbin: enforceFe is granted by default (acl.enforce → true).
vi.mock('@/server/auth/acl', () => ({ enforce: vi.fn().mockResolvedValue(true) }));

const getService = vi.fn();
const updateServiceService = vi.fn();
const deleteServiceService = vi.fn();
vi.mock('@/server/services/form-engine/authoring.service', () => ({
  getService: (...a: unknown[]) => getService(...a),
  updateServiceService: (...a: unknown[]) => updateServiceService(...a),
  deleteServiceService: (...a: unknown[]) => deleteServiceService(...a),
}));

const SERVICE_ID = 'svc-1';
const params = Promise.resolve({ serviceId: SERVICE_ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/form-engine/services/${SERVICE_ID}`), { params });
}
async function callPut(body: unknown): Promise<Response> {
  const { PUT } = await import('./route');
  const req = new NextRequest(`http://localhost/api/form-engine/services/${SERVICE_ID}`, {
    method: 'PUT', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PUT(req, { params });
}
async function callDelete(): Promise<Response> {
  const { DELETE } = await import('./route');
  return DELETE(new NextRequest(`http://localhost/api/form-engine/services/${SERVICE_ID}`, { method: 'DELETE' }), { params });
}

describe('GET/PUT/DELETE /api/form-engine/services/[serviceId]', () => {
  beforeEach(() => {
    getService.mockReset();
    updateServiceService.mockReset();
    deleteServiceService.mockReset();
  });

  it('GET returns the service (200) by id', async () => {
    getService.mockResolvedValue({ id: SERVICE_ID, name: 'Intake' });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: SERVICE_ID, name: 'Intake' });
    expect(getService).toHaveBeenCalledWith(mockCtx, SERVICE_ID);
  });

  it('GET maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    getService.mockRejectedValue(new NotFoundError('service_not_found'));
    expect((await callGet()).status).toBe(404);
  });

  it('PUT updates and returns 200 with parsed input', async () => {
    updateServiceService.mockResolvedValue({ id: SERVICE_ID, name: 'Renamed' });
    const res = await callPut({ name: 'Renamed' });
    expect(res.status).toBe(200);
    expect(updateServiceService).toHaveBeenCalledWith(mockCtx, SERVICE_ID, { name: 'Renamed' });
  });

  it('PUT rejects unknown fields (.strict) with 400', async () => {
    const res = await callPut({ bogus: true });
    expect(res.status).toBe(400);
    expect(updateServiceService).not.toHaveBeenCalled();
  });

  it('PUT maps a service ConflictError to 409', async () => {
    const { ConflictError } = await import('@/server/http/errors');
    updateServiceService.mockRejectedValue(new ConflictError('name_taken'));
    expect((await callPut({ name: 'Dup' })).status).toBe(409);
  });

  it('DELETE removes the service and returns ok', async () => {
    deleteServiceService.mockResolvedValue(undefined);
    const res = await callDelete();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(deleteServiceService).toHaveBeenCalledWith(mockCtx, SERVICE_ID);
  });

  it('DELETE maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    deleteServiceService.mockRejectedValue(new NotFoundError('service_not_found'));
    expect((await callDelete()).status).toBe(404);
  });
});
