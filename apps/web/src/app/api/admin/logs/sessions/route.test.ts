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

const listActiveSessionsService = vi.fn();
const revokeSessionService = vi.fn();
vi.mock('@/server/services/session.service', () => ({
  listActiveSessionsService: (...a: unknown[]) => listActiveSessionsService(...a),
  revokeSessionService: (...a: unknown[]) => revokeSessionService(...a),
}));

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/admin/logs/sessions?${qs}`), { params: Promise.resolve({}) });
}
async function callDelete(body: unknown): Promise<Response> {
  const { DELETE } = await import('./route');
  const req = new NextRequest('http://localhost/api/admin/logs/sessions', {
    method: 'DELETE', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return DELETE(req, { params: Promise.resolve({}) });
}

describe('/api/admin/logs/sessions', () => {
  beforeEach(() => {
    listActiveSessionsService.mockReset();
    revokeSessionService.mockReset();
  });

  it('GET lists sessions with parsed query (200)', async () => {
    listActiveSessionsService.mockResolvedValue({ items: [], nextCursor: null });
    const res = await callGet('kind=STAFF&limit=10');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ items: [], nextCursor: null });
    expect(listActiveSessionsService).toHaveBeenCalledWith(
      mockCtx, expect.objectContaining({ kind: 'STAFF', limit: 10 }),
    );
  });

  it('GET rejects an invalid query with 400', async () => {
    const res = await callGet('kind=BOGUS');
    expect(res.status).toBe(400);
    expect(listActiveSessionsService).not.toHaveBeenCalled();
  });

  it('DELETE revokes a session family (200)', async () => {
    revokeSessionService.mockResolvedValue({ revoked: 1 });
    const res = await callDelete({ familyId: 'fam-1', reason: 'admin revoke' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ revoked: 1 });
    expect(revokeSessionService).toHaveBeenCalledWith(mockCtx, 'fam-1', 'admin revoke');
  });

  it('DELETE rejects a missing familyId with 400', async () => {
    const res = await callDelete({ reason: 'x' });
    expect(res.status).toBe(400);
    expect(revokeSessionService).not.toHaveBeenCalled();
  });

  it('DELETE maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    revokeSessionService.mockRejectedValue(new NotFoundError('session'));
    const res = await callDelete({ familyId: 'fam-1', reason: 'gone' });
    expect(res.status).toBe(404);
  });
});
