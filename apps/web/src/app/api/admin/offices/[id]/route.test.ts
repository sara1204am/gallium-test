import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger } as unknown as RequestContext;

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

vi.mock('@/server/http/with-auth', () => {
  // biome-ignore lint/suspicious/noExplicitAny: test harness passthrough mirroring the wrapper's generic signature.
  const withAuth = (handler: any) => async (req: any, routeCtx?: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError, ValidationError } = await import('@/server/http/errors');
    const { ZodError } = await import('zod');
    const claims = { sub: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: ['office-1'] };
    try {
      const params = routeCtx?.params ? await routeCtx.params : {};
      return await handler({ req, ctx: mockCtx, claims, params });
    } catch (e) {
      if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { withAuth, requireAuth: vi.fn() };
});

const getOfficeService = vi.fn();
const updateOfficeService = vi.fn();
const deleteOfficeService = vi.fn();
vi.mock('@/server/services/office.service', () => ({
  getOfficeService: (...a: unknown[]) => getOfficeService(...a),
  updateOfficeService: (...a: unknown[]) => updateOfficeService(...a),
  deleteOfficeService: (...a: unknown[]) => deleteOfficeService(...a),
}));

const ID = 'office-1';
const params = Promise.resolve({ id: ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/admin/offices/${ID}`), { params });
}
async function callPut(body: unknown): Promise<Response> {
  const { PUT } = await import('./route');
  const req = new NextRequest(`http://localhost/api/admin/offices/${ID}`, {
    method: 'PUT', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PUT(req, { params });
}
async function callDelete(): Promise<Response> {
  const { DELETE } = await import('./route');
  return DELETE(new NextRequest(`http://localhost/api/admin/offices/${ID}`, { method: 'DELETE' }), { params });
}

describe('GET/PUT/DELETE /api/admin/offices/[id]', () => {
  beforeEach(() => {
    getOfficeService.mockReset();
    updateOfficeService.mockReset();
    deleteOfficeService.mockReset();
  });

  it('GET returns the office (200) scoped by id', async () => {
    getOfficeService.mockResolvedValue({ id: ID, code: 'HQ' });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(getOfficeService).toHaveBeenCalledWith(mockCtx, ID);
  });

  it('GET maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    getOfficeService.mockRejectedValue(new NotFoundError('office'));
    expect((await callGet()).status).toBe(404);
  });

  it('PUT updates and returns 200 with parsed input', async () => {
    updateOfficeService.mockResolvedValue({ id: ID, name: 'New' });
    const res = await callPut({ name: 'New' });
    expect(res.status).toBe(200);
    expect(updateOfficeService).toHaveBeenCalledWith(mockCtx, ID, { name: 'New' });
  });

  it('PUT rejects an unknown field (.strict) with 400', async () => {
    const res = await callPut({ bogus: 1 });
    expect(res.status).toBe(400);
    expect(updateOfficeService).not.toHaveBeenCalled();
  });

  it('DELETE returns ok', async () => {
    deleteOfficeService.mockResolvedValue(undefined);
    const res = await callDelete();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(deleteOfficeService).toHaveBeenCalledWith(mockCtx, ID);
  });

  it('DELETE maps a service ConflictError to 409 (has children)', async () => {
    const { ConflictError } = await import('@/server/http/errors');
    deleteOfficeService.mockRejectedValue(new ConflictError('has_children'));
    expect((await callDelete()).status).toBe(409);
  });
});
