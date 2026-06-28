import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

// Role-injecting passthrough: a test can override the resolved claims.roles.
const claimsRef: { roles: string[] } = { roles: ['admin'] };
vi.mock('@/server/http/with-auth', () => {
  const requireAuth = vi.fn(async (_req?: unknown) => ({
    sub: 'user-1', email: 'staff@example.com', roles: claimsRef.roles, officeIds: ['office-1'],
  }));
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

const repo = { listAiSettings: vi.fn(), upsertAiSetting: vi.fn(), deleteAiSetting: vi.fn() };
vi.mock('@/server/repositories/office-ai-settings.repository', () => ({
  listAiSettings: (...a: unknown[]) => repo.listAiSettings(...a),
  upsertAiSetting: (...a: unknown[]) => repo.upsertAiSetting(...a),
  deleteAiSetting: (...a: unknown[]) => repo.deleteAiSetting(...a),
}));

const publish = vi.fn();
vi.mock('@/server/redis', () => ({ redis: { publish: (...a: unknown[]) => publish(...a) } }));

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/admin/ai-settings?${qs}`), { params: Promise.resolve({}) });
}
async function callPut(body: unknown): Promise<Response> {
  const { PUT } = await import('./route');
  const req = new NextRequest('http://localhost/api/admin/ai-settings', {
    method: 'PUT', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PUT(req, { params: Promise.resolve({}) });
}
async function callDelete(body: unknown): Promise<Response> {
  const { DELETE } = await import('./route');
  const req = new NextRequest('http://localhost/api/admin/ai-settings', {
    method: 'DELETE', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return DELETE(req, { params: Promise.resolve({}) });
}

describe('/api/admin/ai-settings', () => {
  beforeEach(() => {
    claimsRef.roles = ['admin'];
    for (const fn of Object.values(repo)) fn.mockReset();
    publish.mockReset().mockResolvedValue(undefined);
  });

  it('GET lists settings for the given office (200)', async () => {
    repo.listAiSettings.mockResolvedValue([{ capKey: 'x', enabled: true }]);
    const res = await callGet('officeId=office-9');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([{ capKey: 'x', enabled: true }]);
    expect(repo.listAiSettings).toHaveBeenCalledWith(mockCtx.prisma, 'office-9');
  });

  it('GET returns 403 for a non-admin role', async () => {
    claimsRef.roles = ['viewer'];
    const res = await callGet();
    expect(res.status).toBe(403);
    expect(repo.listAiSettings).not.toHaveBeenCalled();
  });

  it('PUT upserts a capability for an office and publishes (200)', async () => {
    repo.upsertAiSetting.mockResolvedValue({ capKey: 'cap', enabled: true });
    const res = await callPut({ capKey: 'cap', enabled: true, officeId: 'office-3' });
    expect(res.status).toBe(200);
    expect(repo.upsertAiSetting).toHaveBeenCalledWith(mockCtx.prisma, 'office-3', 'cap', true, 'user-1');
    expect(publish).toHaveBeenCalled();
  });

  it('PUT to a global setting (officeId null) requires super_admin → 403 for admin', async () => {
    const res = await callPut({ capKey: 'cap', enabled: true, officeId: null });
    expect(res.status).toBe(403);
    expect(repo.upsertAiSetting).not.toHaveBeenCalled();
  });

  it('PUT rejects an invalid body with 400', async () => {
    const res = await callPut({ capKey: 'cap' });
    expect(res.status).toBe(400);
    expect(repo.upsertAiSetting).not.toHaveBeenCalled();
  });

  it('DELETE resets a capability and publishes (200)', async () => {
    repo.deleteAiSetting.mockResolvedValue(undefined);
    const res = await callDelete({ capKey: 'cap', officeId: 'office-3' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(repo.deleteAiSetting).toHaveBeenCalledWith(mockCtx.prisma, 'office-3', 'cap');
  });
});
