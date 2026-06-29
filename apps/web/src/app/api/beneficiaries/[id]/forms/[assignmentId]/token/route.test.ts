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

const enforce = vi.fn();
vi.mock('@/server/auth/acl', () => ({ enforce: (...a: unknown[]) => enforce(...a) }));

const mintAssignmentToken = vi.fn();
vi.mock('@/server/services/beneficiary-form.service', () => ({
  mintAssignmentToken: (...a: unknown[]) => mintAssignmentToken(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const AID = '22222222-2222-2222-2222-222222222222';
const params = Promise.resolve({ id: ID, assignmentId: AID });

async function callPost(): Promise<Response> {
  const { POST } = await import('./route');
  return POST(new NextRequest(`http://localhost/api/beneficiaries/${ID}/forms/${AID}/token`, { method: 'POST' }), { params });
}

describe('POST /api/beneficiaries/[id]/forms/[assignmentId]/token', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    mintAssignmentToken.mockReset().mockResolvedValue({ token: 'plain-token' });
  });

  it('mints a token and returns 201', async () => {
    const res = await callPost();
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ token: 'plain-token' });
    expect(mintAssignmentToken).toHaveBeenCalledWith(mockCtx, AID);
  });

  it('returns 403 when ACL denies', async () => {
    enforce.mockResolvedValue(false);
    const res = await callPost();
    expect(res.status).toBe(403);
    expect(mintAssignmentToken).not.toHaveBeenCalled();
  });

  it('maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    mintAssignmentToken.mockRejectedValue(new NotFoundError('assignment'));
    expect((await callPost()).status).toBe(404);
  });
});
