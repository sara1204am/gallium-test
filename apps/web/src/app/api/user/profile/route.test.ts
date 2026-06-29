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

const getUserProfile = vi.fn();
const updateProfile = vi.fn();
vi.mock('@/server/services/user-profile.service', () => ({
  getUserProfile: (...a: unknown[]) => getUserProfile(...a),
  updateProfile: (...a: unknown[]) => updateProfile(...a),
}));

function callGet(): Promise<Response> {
  return import('./route').then(({ GET }) =>
    GET(new NextRequest('http://localhost/api/user/profile'), { params: Promise.resolve({}) }),
  );
}
function callPatch(body: unknown): Promise<Response> {
  return import('./route').then(({ PATCH }) =>
    PATCH(new NextRequest('http://localhost/api/user/profile', {
      method: 'PATCH', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
    }), { params: Promise.resolve({}) }),
  );
}

describe('/api/user/profile', () => {
  beforeEach(() => {
    getUserProfile.mockReset();
    updateProfile.mockReset();
  });

  it('GET returns the profile (200)', async () => {
    getUserProfile.mockResolvedValue({ id: 'user-1', firstName: 'Ada' });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: 'user-1', firstName: 'Ada' });
  });

  it('PATCH updates the profile (200)', async () => {
    updateProfile.mockResolvedValue(undefined);
    const res = await callPatch({ firstName: 'Grace' });
    expect(res.status).toBe(200);
    expect(updateProfile).toHaveBeenCalledWith(mockCtx, 'user-1', { firstName: 'Grace' });
  });

  it('PATCH rejects unknown fields with 400', async () => {
    const res = await callPatch({ role: 'admin' });
    expect(res.status).toBe(400);
    expect(updateProfile).not.toHaveBeenCalled();
  });
});
