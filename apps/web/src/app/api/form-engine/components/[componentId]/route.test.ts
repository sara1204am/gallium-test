import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'r', ip: '127.0.0.1', prisma: {}, redis: {}, user: { id: 'user-1' }, logger: mockLogger };

vi.mock('@/server/http/context', () => ({ buildContext: vi.fn(() => mockCtx), extractIp: vi.fn(() => '127.0.0.1') }));
vi.mock('@/server/http/with-auth', () => {
  const claims = { sub: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: ['o1'] };
  // biome-ignore lint/suspicious/noExplicitAny: test passthrough.
  const withAuth = (handler: any) => async (req: any, routeCtx?: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError, ValidationError } = await import('@/server/http/errors');
    const { ZodError } = await import('zod');
    try {
      const params = routeCtx?.params ? await routeCtx.params : {};
      return await handler({ req, ctx: mockCtx, claims, params });
    } catch (e) {
      if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { withAuth };
});

const enforce = vi.fn();
vi.mock('@/server/auth/acl', () => ({ enforce: (...a: unknown[]) => enforce(...a) }));

const getComponent = vi.fn();
const updateComponentService = vi.fn();
const deleteComponentService = vi.fn();
vi.mock('@/server/services/form-engine/authoring.service', () => ({
  getComponent: (...a: unknown[]) => getComponent(...a),
  updateComponentService: (...a: unknown[]) => updateComponentService(...a),
  deleteComponentService: (...a: unknown[]) => deleteComponentService(...a),
}));

const ID = 'comp-1';
const params = Promise.resolve({ componentId: ID });
async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/form-engine/components/${ID}`), { params });
}
async function callPut(body: unknown): Promise<Response> {
  const { PUT } = await import('./route');
  const req = new NextRequest(`http://localhost/api/form-engine/components/${ID}`, {
    method: 'PUT', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PUT(req, { params });
}
async function callDelete(): Promise<Response> {
  const { DELETE } = await import('./route');
  return DELETE(new NextRequest(`http://localhost/api/form-engine/components/${ID}`, { method: 'DELETE' }), { params });
}

describe('GET/PUT/DELETE /api/form-engine/components/[componentId]', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    getComponent.mockReset();
    updateComponentService.mockReset();
    deleteComponentService.mockReset();
  });

  it('GET returns the component (200)', async () => {
    getComponent.mockResolvedValue({ id: ID, name: 'General' });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: ID, name: 'General' });
  });

  it('GET returns 403 when Casbin denies read', async () => {
    enforce.mockResolvedValue(false);
    expect((await callGet()).status).toBe(403);
  });

  it('PUT updates the component (200)', async () => {
    updateComponentService.mockResolvedValue({ id: ID, name: 'Renamed' });
    const res = await callPut({ name: 'Renamed' });
    expect(res.status).toBe(200);
    expect(updateComponentService).toHaveBeenCalled();
  });

  it('PUT rejects an unknown field (.strict) with 400', async () => {
    const res = await callPut({ bogus: true });
    expect(res.status).toBe(400);
    expect(updateComponentService).not.toHaveBeenCalled();
  });

  it('DELETE removes the component (200)', async () => {
    deleteComponentService.mockResolvedValue(undefined);
    const res = await callDelete();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });
});
