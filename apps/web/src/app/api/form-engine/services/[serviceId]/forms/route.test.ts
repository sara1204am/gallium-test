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

const getServiceForms = vi.fn();
const setServiceForms = vi.fn();
vi.mock('@/server/services/form-engine/authoring.service', () => ({
  getServiceForms: (...a: unknown[]) => getServiceForms(...a),
  setServiceForms: (...a: unknown[]) => setServiceForms(...a),
}));

const ID = 'svc-1';
const params = Promise.resolve({ serviceId: ID });
async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/form-engine/services/${ID}/forms`), { params });
}
async function callPut(body: unknown): Promise<Response> {
  const { PUT } = await import('./route');
  const req = new NextRequest(`http://localhost/api/form-engine/services/${ID}/forms`, {
    method: 'PUT', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PUT(req, { params });
}

describe('GET/PUT /api/form-engine/services/[serviceId]/forms', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    getServiceForms.mockReset();
    setServiceForms.mockReset();
  });

  it('GET returns assigned form ids (200)', async () => {
    getServiceForms.mockResolvedValue(['f1', 'f2']);
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(['f1', 'f2']);
  });

  it('PUT replaces the assignment list (200)', async () => {
    setServiceForms.mockResolvedValue(undefined);
    const res = await callPut({ formIds: ['f1', 'f3'] });
    expect(res.status).toBe(200);
    expect(setServiceForms).toHaveBeenCalledWith(mockCtx, ID, ['f1', 'f3']);
  });

  it('PUT rejects an unknown field (.strict) with 400', async () => {
    const res = await callPut({ formIds: [], bogus: 1 });
    expect(res.status).toBe(400);
    expect(setServiceForms).not.toHaveBeenCalled();
  });

  it('PUT returns 403 when Casbin denies author', async () => {
    enforce.mockResolvedValue(false);
    expect((await callPut({ formIds: [] })).status).toBe(403);
  });
});
