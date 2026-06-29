import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'r', ip: '127.0.0.1', prisma: {}, redis: {}, user: { id: 'user-1' }, logger: mockLogger };

vi.mock('@/server/http/context', () => ({ buildContext: vi.fn(() => mockCtx), extractIp: vi.fn(() => '127.0.0.1') }));
vi.mock('@/server/http/with-auth', () => {
  const claims = { sub: 'user-1', email: 'staff@example.com', roles: ['editor'], officeIds: ['o1'] };
  // biome-ignore lint/suspicious/noExplicitAny: test passthrough.
  const withAuth = (handler: any) => async (req: any, routeCtx?: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError, ValidationError } = await import('@/server/http/errors');
    const { ZodError } = await import('zod');
    try {
      const params = routeCtx?.params ?? Promise.resolve({});
      return await handler({ req, ctx: mockCtx, claims, params });
    } catch (e) {
      if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { withAuth };
});

const setSubscriptionStatus = vi.fn();
const deleteSubscription = vi.fn();
vi.mock('@/server/services/report-subscription.service', () => ({
  setSubscriptionStatus: (...a: unknown[]) => setSubscriptionStatus(...a),
  deleteSubscription: (...a: unknown[]) => deleteSubscription(...a),
}));
const requireSchedule = vi.fn();
vi.mock('@/server/services/report-acl.service', () => ({ requireSchedule: (...a: unknown[]) => requireSchedule(...a) }));

const ID = 'sub-1';
const params = Promise.resolve({ id: ID });
async function callPatch(body: unknown): Promise<Response> {
  const { PATCH } = await import('./route');
  const req = new NextRequest(`http://localhost/api/reports/subscriptions/${ID}`, {
    method: 'PATCH', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PATCH(req, { params });
}
async function callDelete(): Promise<Response> {
  const { DELETE } = await import('./route');
  return DELETE(new NextRequest(`http://localhost/api/reports/subscriptions/${ID}`, { method: 'DELETE' }), { params });
}

describe('PATCH/DELETE /api/reports/subscriptions/[id]', () => {
  beforeEach(() => {
    requireSchedule.mockReset().mockResolvedValue(undefined);
    setSubscriptionStatus.mockReset();
    deleteSubscription.mockReset();
  });

  it('PATCH updates the status (200)', async () => {
    setSubscriptionStatus.mockResolvedValue({ id: ID, status: 'PAUSED' });
    const res = await callPatch({ status: 'PAUSED' });
    expect(res.status).toBe(200);
    expect(setSubscriptionStatus).toHaveBeenCalledWith(ID, 'user-1', 'PAUSED');
  });

  it('PATCH rejects an invalid status with 400', async () => {
    const res = await callPatch({ status: 'BOGUS' });
    expect(res.status).toBe(400);
    expect(setSubscriptionStatus).not.toHaveBeenCalled();
  });

  it('PATCH maps an ACL ForbiddenError to 403', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    requireSchedule.mockRejectedValue(new ForbiddenError('forbidden'));
    expect((await callPatch({ status: 'ACTIVE' })).status).toBe(403);
  });

  it('DELETE removes the subscription (200)', async () => {
    deleteSubscription.mockResolvedValue(undefined);
    const res = await callDelete();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });
});
