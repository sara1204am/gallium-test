import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

const BENEF_ID = 'benef-1111';
const claims = { sub: BENEF_ID, beneficiaryId: BENEF_ID, email: 'b@example.com' };

vi.mock('@/server/http/with-portal-auth', () => {
  // biome-ignore lint/suspicious/noExplicitAny: test harness passthrough.
  const withPortalAuth = (handler: any) => async (req: any, routeCtx?: any) => {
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
  return { withPortalAuth };
});

const getNotifications = vi.fn();
vi.mock('@/server/services/portal-notifications.service', () => ({
  getNotifications: (...a: unknown[]) => getNotifications(...a),
}));

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/portal/notifications${qs}`), { params: Promise.resolve({}) });
}

describe('GET /api/portal/notifications', () => {
  beforeEach(() => getNotifications.mockReset().mockResolvedValue([{ id: 'n-1' }]));

  it('lists notifications scoped by beneficiaryId', async () => {
    const res = await callGet('?page=2&limit=10&unread=true');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ notifications: [{ id: 'n-1' }], page: 2, limit: 10 });
    expect(getNotifications).toHaveBeenCalledWith(mockCtx, BENEF_ID, { page: 2, limit: 10, unreadOnly: true });
  });

  it('returns 400 on an invalid query (limit > 100)', async () => {
    const res = await callGet('?limit=500');
    expect(res.status).toBe(400);
    expect(getNotifications).not.toHaveBeenCalled();
  });

  it('maps a thrown service error to its status', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    getNotifications.mockRejectedValueOnce(new ForbiddenError('forbidden'));
    expect((await callGet()).status).toBe(403);
  });
});
