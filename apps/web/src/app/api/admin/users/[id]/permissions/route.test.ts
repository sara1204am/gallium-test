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

const getUserPermissionsService = vi.fn();
const updateUserPermissionsService = vi.fn();
vi.mock('@/server/services/admin-user.service', () => ({
  getUserPermissionsService: (...a: unknown[]) => getUserPermissionsService(...a),
  updateUserPermissionsService: (...a: unknown[]) => updateUserPermissionsService(...a),
}));

const ID = 'user-9';
const params = Promise.resolve({ id: ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/admin/users/${ID}/permissions`), { params });
}
async function callPut(body: unknown): Promise<Response> {
  const { PUT } = await import('./route');
  const req = new NextRequest(`http://localhost/api/admin/users/${ID}/permissions`, {
    method: 'PUT', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PUT(req, { params });
}

describe('GET/PUT /api/admin/users/[id]/permissions', () => {
  beforeEach(() => {
    getUserPermissionsService.mockReset();
    updateUserPermissionsService.mockReset();
  });

  it('GET lists the per-user overrides (200) scoped by id', async () => {
    getUserPermissionsService.mockResolvedValue([{ resource: 'beneficiary', action: 'read' }]);
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(getUserPermissionsService).toHaveBeenCalledWith(mockCtx, ID);
  });

  it('PUT replaces the overrides and returns 200 with parsed body', async () => {
    updateUserPermissionsService.mockResolvedValue({ updated: 1 });
    const body = { permissions: [{ resource: 'beneficiary', action: 'read', effect: 'grant' }] };
    const res = await callPut(body);
    expect(res.status).toBe(200);
    expect(updateUserPermissionsService).toHaveBeenCalledWith(mockCtx, ID, body);
  });

  it('PUT rejects an invalid effect with 400', async () => {
    const res = await callPut({ permissions: [{ resource: 'r', action: 'read', effect: 'maybe' }] });
    expect(res.status).toBe(400);
    expect(updateUserPermissionsService).not.toHaveBeenCalled();
  });

  it('PUT maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    updateUserPermissionsService.mockRejectedValue(new NotFoundError('user'));
    const res = await callPut({ permissions: [] });
    expect(res.status).toBe(404);
  });
});
