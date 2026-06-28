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

const getWorkbenchForm = vi.fn();
const autosaveWorkbenchForm = vi.fn();
const deleteWorkbenchFormService = vi.fn();
vi.mock('@/server/services/form-engine/authoring.service', () => ({
  getWorkbenchForm: (...a: unknown[]) => getWorkbenchForm(...a),
  autosaveWorkbenchForm: (...a: unknown[]) => autosaveWorkbenchForm(...a),
  deleteWorkbenchFormService: (...a: unknown[]) => deleteWorkbenchFormService(...a),
}));

const ID = 'form-1';
const params = Promise.resolve({ formId: ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/form-engine/workbench-forms/${ID}`), { params });
}
async function callPut(body: unknown): Promise<Response> {
  const { PUT } = await import('./route');
  const req = new NextRequest(`http://localhost/api/form-engine/workbench-forms/${ID}`, {
    method: 'PUT', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PUT(req, { params });
}
async function callDelete(): Promise<Response> {
  const { DELETE } = await import('./route');
  return DELETE(new NextRequest(`http://localhost/api/form-engine/workbench-forms/${ID}`, { method: 'DELETE' }), { params });
}

describe('GET/PUT/DELETE /api/form-engine/workbench-forms/[formId]', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    getWorkbenchForm.mockReset();
    autosaveWorkbenchForm.mockReset();
    deleteWorkbenchFormService.mockReset().mockResolvedValue(undefined);
  });

  it('GET returns the form (200)', async () => {
    getWorkbenchForm.mockResolvedValue({ id: ID, title: 'Intake' });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: ID, title: 'Intake' });
  });

  it('GET returns 403 when Casbin denies read', async () => {
    enforce.mockResolvedValue(false);
    expect((await callGet()).status).toBe(403);
    expect(getWorkbenchForm).not.toHaveBeenCalled();
  });

  it('PUT autosaves a partial update (200)', async () => {
    autosaveWorkbenchForm.mockResolvedValue(undefined);
    const res = await callPut({ title: 'Renamed' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it('PUT rejects an unknown field (.strict) with 400', async () => {
    const res = await callPut({ bogus: true });
    expect(res.status).toBe(400);
    expect(autosaveWorkbenchForm).not.toHaveBeenCalled();
  });

  it('DELETE removes the form (200)', async () => {
    deleteWorkbenchFormService.mockResolvedValue(undefined);
    const res = await callDelete();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it('DELETE maps a service ConflictError to 409', async () => {
    const { ConflictError } = await import('@/server/http/errors');
    deleteWorkbenchFormService.mockRejectedValue(new ConflictError('common_fields_form'));
    expect((await callDelete()).status).toBe(409);
  });
});
