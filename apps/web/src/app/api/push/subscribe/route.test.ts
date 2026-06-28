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

const upsertSubscription = vi.fn();
vi.mock('@/server/repositories/push-subscription.repository', () => ({
  upsertSubscription: (...a: unknown[]) => upsertSubscription(...a),
}));

function callPost(body: unknown): Promise<Response> {
  return import('./route').then(({ POST }) =>
    POST(new NextRequest('http://localhost/api/push/subscribe', {
      method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
    }), { params: Promise.resolve({}) }),
  );
}

const goodBody = {
  endpoint: 'https://push.example.com/abc',
  keys: { p256dh: 'k1', auth: 'k2' },
};

describe('POST /api/push/subscribe', () => {
  beforeEach(() => upsertSubscription.mockReset());

  it('upserts the subscription and returns 201', async () => {
    upsertSubscription.mockResolvedValue({ id: 'sub-1' });
    const res = await callPost(goodBody);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: 'sub-1' });
  });

  it('400 on a non-URL endpoint', async () => {
    const res = await callPost({ ...goodBody, endpoint: 'not-a-url' });
    expect(res.status).toBe(400);
    expect(upsertSubscription).not.toHaveBeenCalled();
  });
});
