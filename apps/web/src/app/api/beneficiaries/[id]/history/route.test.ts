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

const listBeneficiaryHistory = vi.fn();
vi.mock('@/server/services/beneficiary-history.service', () => ({
  listBeneficiaryHistory: (...a: unknown[]) => listBeneficiaryHistory(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const params = Promise.resolve({ id: ID });

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/beneficiaries/${ID}/history${qs}`), { params });
}

describe('GET /api/beneficiaries/[id]/history', () => {
  beforeEach(() => {
    listBeneficiaryHistory.mockReset().mockResolvedValue({ rows: [{ id: 'h-1' }], nextCursor: 'c2' });
  });

  it('returns the timeline page with default paging (200)', async () => {
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ rows: [{ id: 'h-1' }], nextCursor: 'c2' });
    expect(listBeneficiaryHistory).toHaveBeenCalledWith(mockCtx, ID, { cursor: undefined, limit: 30 });
  });

  it('forwards limit + cursor from the query string', async () => {
    await callGet('?limit=10&cursor=abc');
    expect(listBeneficiaryHistory).toHaveBeenCalledWith(mockCtx, ID, { cursor: 'abc', limit: 10 });
  });

  it('maps a service ForbiddenError to 403', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    listBeneficiaryHistory.mockRejectedValue(new ForbiddenError('forbidden'));
    expect((await callGet()).status).toBe(403);
  });
});
