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

const requirePkiAdmin = vi.fn();
vi.mock('@/server/services/report-acl.service', () => ({
  requirePkiAdmin: (...a: unknown[]) => requirePkiAdmin(...a),
}));

const revokeUserCertificate = vi.fn();
vi.mock('@/server/reports/pki/revocation', () => ({
  revokeUserCertificate: (...a: unknown[]) => revokeUserCertificate(...a),
}));

const SERIAL = 'AB12CD';
const params = Promise.resolve({ serial: SERIAL });
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/reports/admin/pki/certificates/${SERIAL}/revoke`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params });
}

describe('POST /api/reports/admin/pki/certificates/[serial]/revoke', () => {
  beforeEach(() => {
    requirePkiAdmin.mockReset().mockResolvedValue(undefined);
    revokeUserCertificate.mockReset();
  });

  it('revokes the certificate by serial (200)', async () => {
    revokeUserCertificate.mockResolvedValue(undefined);
    const res = await callPost({ userId: 'u-9', reason: 'compromised' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ revoked: true, serialNumber: SERIAL });
    expect(revokeUserCertificate).toHaveBeenCalledWith('u-9', SERIAL, 'compromised');
  });

  it('defaults reason to "unspecified" when omitted', async () => {
    revokeUserCertificate.mockResolvedValue(undefined);
    await callPost({ userId: 'u-9' });
    expect(revokeUserCertificate).toHaveBeenCalledWith('u-9', SERIAL, 'unspecified');
  });

  it('rejects an invalid body with 400', async () => {
    const res = await callPost({});
    expect(res.status).toBe(400);
    expect(revokeUserCertificate).not.toHaveBeenCalled();
  });

  it('returns 400 revoke_failed when revocation throws', async () => {
    revokeUserCertificate.mockRejectedValueOnce(new Error('unknown serial'));
    const res = await callPost({ userId: 'u-9' });
    expect(res.status).toBe(400);
  });

  it('maps a requirePkiAdmin ForbiddenError to 403', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    requirePkiAdmin.mockRejectedValueOnce(new ForbiddenError('forbidden'));
    expect((await callPost({ userId: 'u-9' })).status).toBe(403);
  });
});
