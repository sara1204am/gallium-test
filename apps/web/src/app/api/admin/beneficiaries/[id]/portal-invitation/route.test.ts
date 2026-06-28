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

const sendPortalInvitation = vi.fn();
vi.mock('@/server/services/portal-staff.service', () => ({
  sendPortalInvitation: (...a: unknown[]) => sendPortalInvitation(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const params = Promise.resolve({ id: ID });

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/admin/beneficiaries/${ID}/portal-invitation`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params });
}

describe('POST /api/admin/beneficiaries/[id]/portal-invitation', () => {
  beforeEach(() => {
    sendPortalInvitation.mockReset().mockResolvedValue(undefined);
  });

  it('sends the invitation and returns 201', async () => {
    const res = await callPost({ email: 'ben@example.com' });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true });
    expect(sendPortalInvitation).toHaveBeenCalledWith(mockCtx, ID, { email: 'ben@example.com' });
  });

  it('rejects an invalid email with 400', async () => {
    const res = await callPost({ email: 'not-an-email' });
    expect(res.status).toBe(400);
    expect(sendPortalInvitation).not.toHaveBeenCalled();
  });

  it('maps a service ConflictError to 409', async () => {
    const { ConflictError } = await import('@/server/http/errors');
    sendPortalInvitation.mockRejectedValue(new ConflictError('already_invited'));
    expect((await callPost({ email: 'ben@example.com' })).status).toBe(409);
  });
});
