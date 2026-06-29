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

const issueUserCertificate = vi.fn();
vi.mock('@/server/reports/pki/certificate', () => ({
  issueUserCertificate: (...a: unknown[]) => issueUserCertificate(...a),
}));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/reports/admin/pki/certificates', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('POST /api/reports/admin/pki/certificates', () => {
  beforeEach(() => {
    requirePkiAdmin.mockReset().mockResolvedValue(undefined);
    issueUserCertificate.mockReset();
  });

  it('issues a certificate (201)', async () => {
    issueUserCertificate.mockResolvedValue({ serialNumber: 'AB12', validTo: '2027-01-01' });
    const res = await callPost({ userId: 'u-9', commonName: 'Jane Doe' });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ serialNumber: 'AB12', validTo: '2027-01-01' });
    expect(issueUserCertificate).toHaveBeenCalledWith('u-9', 'Jane Doe');
  });

  it('rejects an invalid body with 400', async () => {
    const res = await callPost({ userId: 'u-9' });
    expect(res.status).toBe(400);
    expect(issueUserCertificate).not.toHaveBeenCalled();
  });

  it('returns 500 when issuing throws', async () => {
    issueUserCertificate.mockRejectedValueOnce(new Error('keystore offline'));
    const res = await callPost({ userId: 'u-9', commonName: 'Jane Doe' });
    expect(res.status).toBe(500);
  });

  it('maps a requirePkiAdmin ForbiddenError to 403', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    requirePkiAdmin.mockRejectedValueOnce(new ForbiddenError('forbidden'));
    const res = await callPost({ userId: 'u-9', commonName: 'Jane Doe' });
    expect(res.status).toBe(403);
    expect(issueUserCertificate).not.toHaveBeenCalled();
  });
});
