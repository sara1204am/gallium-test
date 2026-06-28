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

const getUserService = vi.fn();
const updateUserService = vi.fn();
const deactivateUserService = vi.fn();
vi.mock('@/server/services/admin-user.service', () => ({
  getUserService: (...a: unknown[]) => getUserService(...a),
  updateUserService: (...a: unknown[]) => updateUserService(...a),
  deactivateUserService: (...a: unknown[]) => deactivateUserService(...a),
}));

const ID = 'user-9';
const params = Promise.resolve({ id: ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/admin/users/${ID}`), { params });
}
async function callPut(body: unknown): Promise<Response> {
  const { PUT } = await import('./route');
  const req = new NextRequest(`http://localhost/api/admin/users/${ID}`, {
    method: 'PUT', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PUT(req, { params });
}
async function callDelete(): Promise<Response> {
  const { DELETE } = await import('./route');
  return DELETE(new NextRequest(`http://localhost/api/admin/users/${ID}`, { method: 'DELETE' }), { params });
}

describe('GET/PUT/DELETE /api/admin/users/[id]', () => {
  beforeEach(() => {
    getUserService.mockReset();
    updateUserService.mockReset();
    deactivateUserService.mockReset();
  });

  it('GET returns the user (200) scoped by id', async () => {
    getUserService.mockResolvedValue({ id: ID, email: 'a@example.com' });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(getUserService).toHaveBeenCalledWith(mockCtx, ID);
  });

  it('PUT updates and returns 200 with parsed body', async () => {
    updateUserService.mockResolvedValue({ id: ID, firstName: 'Ada' });
    const res = await callPut({ firstName: 'Ada' });
    expect(res.status).toBe(200);
    expect(updateUserService).toHaveBeenCalledWith(mockCtx, ID, { firstName: 'Ada' });
  });

  it('PUT rejects an invalid status enum with 400', async () => {
    const res = await callPut({ status: 'banned' });
    expect(res.status).toBe(400);
    expect(updateUserService).not.toHaveBeenCalled();
  });

  it('DELETE deactivates and returns ok', async () => {
    deactivateUserService.mockResolvedValue(undefined);
    const res = await callDelete();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(deactivateUserService).toHaveBeenCalledWith(mockCtx, ID);
  });

  it('DELETE maps a service ForbiddenError to 403', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    deactivateUserService.mockRejectedValue(new ForbiddenError('cannot_self_deactivate'));
    expect((await callDelete()).status).toBe(403);
  });
});
