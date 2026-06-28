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

const closeEngagementService = vi.fn();
vi.mock('@/server/services/engagement.service', () => ({
  closeEngagementService: (...a: unknown[]) => closeEngagementService(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const EID = '55555555-5555-5555-5555-555555555555';
const params = Promise.resolve({ id: ID, engagementId: EID });

async function callPatch(body: unknown): Promise<Response> {
  const { PATCH } = await import('./route');
  const req = new NextRequest(`http://localhost/api/beneficiaries/${ID}/engagements/${EID}`, {
    method: 'PATCH', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PATCH(req, { params });
}

describe('PATCH /api/beneficiaries/[id]/engagements/[engagementId]', () => {
  beforeEach(() => {
    closeEngagementService.mockReset().mockResolvedValue({ status: 'closed' });
  });

  it('close passes the notes through to the service (200)', async () => {
    const res = await callPatch({ action: 'close', notes: 'done' });
    expect(res.status).toBe(200);
    expect(closeEngagementService).toHaveBeenCalledWith(mockCtx, ID, EID, 'done');
  });

  it('rejects an unknown action with 400', async () => {
    const res = await callPatch({ action: 'reopen' });
    expect(res.status).toBe(400);
    expect(closeEngagementService).not.toHaveBeenCalled();
  });

  it('maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    closeEngagementService.mockRejectedValue(new NotFoundError('engagement'));
    expect((await callPatch({ action: 'close' })).status).toBe(404);
  });
});
