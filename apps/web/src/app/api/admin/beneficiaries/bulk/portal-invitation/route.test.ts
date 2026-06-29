import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const findMany = vi.fn();
const mockCtx = {
  requestId: 'test-request-id',
  ip: '127.0.0.1',
  prisma: { beneficiary: { findMany: (...a: unknown[]) => findMany(...a) } },
  redis: {},
  logger: mockLogger,
};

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

const sendPortalInvitation = vi.fn();
vi.mock('@/server/services/portal-staff.service', () => ({
  sendPortalInvitation: (...a: unknown[]) => sendPortalInvitation(...a),
}));

const ID_A = '11111111-1111-1111-1111-111111111111';
const ID_B = '22222222-2222-2222-2222-222222222222';

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/admin/beneficiaries/bulk/portal-invitation', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('POST /api/admin/beneficiaries/bulk/portal-invitation', () => {
  beforeEach(() => {
    findMany.mockReset();
    sendPortalInvitation.mockReset();
  });

  it('sends to resolved emails and tallies failures (200)', async () => {
    findMany.mockResolvedValue([
      { id: ID_A, email: 'a@x.com' },
      { id: ID_B, email: null },
    ]);
    sendPortalInvitation.mockResolvedValue(undefined);
    const res = await callPost({ beneficiaryIds: [ID_A, ID_B] });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      sent: 1, failed: 1, errors: [{ id: ID_B, reason: 'no_email' }],
    });
    expect(sendPortalInvitation).toHaveBeenCalledWith(mockCtx, ID_A, { email: 'a@x.com' });
  });

  it('records a per-id failure when the send throws', async () => {
    findMany.mockResolvedValue([{ id: ID_A, email: 'a@x.com' }]);
    sendPortalInvitation.mockRejectedValue(new Error('smtp_down'));
    const res = await callPost({ beneficiaryIds: [ID_A] });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      sent: 0, failed: 1, errors: [{ id: ID_A, reason: 'smtp_down' }],
    });
  });

  it('rejects an invalid body with 400', async () => {
    const res = await callPost({ beneficiaryIds: [] });
    expect(res.status).toBe(400);
    expect(findMany).not.toHaveBeenCalled();
  });
});
