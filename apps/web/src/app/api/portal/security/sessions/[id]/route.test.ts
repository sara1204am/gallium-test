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

const revokeOwnSessionService = vi.fn();
vi.mock('@/server/services/session.service', () => ({
  revokeOwnSessionService: (...a: unknown[]) => revokeOwnSessionService(...a),
}));

const FAMILY_ID = 'fam-1';
async function callDelete(body: unknown = {}): Promise<Response> {
  const { DELETE } = await import('./route');
  const req = new NextRequest(`http://localhost/api/portal/security/sessions/${FAMILY_ID}`, {
    method: 'DELETE', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return DELETE(req, { params: Promise.resolve({ id: FAMILY_ID }) });
}

describe('DELETE /api/portal/security/sessions/[id]', () => {
  beforeEach(() => revokeOwnSessionService.mockReset());

  it('revokes the session scoped by beneficiaryId + familyId and returns 200', async () => {
    revokeOwnSessionService.mockResolvedValue({ revokedSession: true });
    const res = await callDelete({ reason: 'lost_device' });
    expect(res.status).toBe(200);
    expect(revokeOwnSessionService).toHaveBeenCalledWith(mockCtx, BENEF_ID, FAMILY_ID, 'lost_device');
  });

  it('returns 204 (idempotent) when nothing was revoked', async () => {
    revokeOwnSessionService.mockResolvedValue({ revokedSession: false });
    const res = await callDelete();
    expect(res.status).toBe(204);
  });

  it('maps a thrown service error to its status', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    revokeOwnSessionService.mockRejectedValueOnce(new NotFoundError('session'));
    expect((await callDelete()).status).toBe(404);
  });
});
