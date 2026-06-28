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
  const requireAuth = vi.fn().mockResolvedValue({
    sub: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: ['office-1'],
  });
  // biome-ignore lint/suspicious/noExplicitAny: test harness passthrough mirroring the wrapper's generic signature.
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

const reorderServiceActivitiesService = vi.fn();
vi.mock('@/server/services/org-link.service', () => ({
  reorderServiceActivitiesService: (...a: unknown[]) => reorderServiceActivitiesService(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const params = Promise.resolve({ id: ID });
const url = `http://localhost/api/admin/services/${ID}/activities/order`;

async function callPut(body: unknown): Promise<Response> {
  const { PUT } = await import('./route');
  const req = new NextRequest(url, {
    method: 'PUT', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PUT(req, { params });
}

const goodItems = [{ id: 'a', sortOrder: 0 }, { id: 'b', sortOrder: 1 }];

describe('PUT /api/admin/services/[id]/activities/order', () => {
  beforeEach(() => {
    reorderServiceActivitiesService.mockReset();
  });

  it('PUT reorders and returns the count (200)', async () => {
    reorderServiceActivitiesService.mockResolvedValue(undefined);
    const res = await callPut({ items: goodItems });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, count: 2 });
    expect(reorderServiceActivitiesService).toHaveBeenCalledWith(mockCtx, goodItems);
  });

  it('PUT rejects an invalid body with 400', async () => {
    const res = await callPut({ items: [] });
    expect(res.status).toBe(400);
    expect(reorderServiceActivitiesService).not.toHaveBeenCalled();
  });

  it('PUT maps a thrown service error to its status (409)', async () => {
    const { ConflictError } = await import('@/server/http/errors');
    reorderServiceActivitiesService.mockRejectedValueOnce(new ConflictError('order_conflict'));
    expect((await callPut({ items: goodItems })).status).toBe(409);
  });
});
