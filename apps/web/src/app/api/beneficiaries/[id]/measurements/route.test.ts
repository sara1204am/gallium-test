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

const listMeasurementsForBeneficiary = vi.fn();
vi.mock('@/server/services/outcome.service', () => ({
  listMeasurementsForBeneficiary: (...a: unknown[]) => listMeasurementsForBeneficiary(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const params = Promise.resolve({ id: ID });

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/beneficiaries/${ID}/measurements${qs}`), { params });
}

describe('GET /api/beneficiaries/[id]/measurements', () => {
  beforeEach(() => {
    listMeasurementsForBeneficiary.mockReset().mockResolvedValue([{ id: 'm-1' }]);
  });

  it('lists measurements (200) with no indicator filter', async () => {
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ rows: [{ id: 'm-1' }] });
    expect(listMeasurementsForBeneficiary).toHaveBeenCalledWith(mockCtx, ID, { indicatorId: undefined });
  });

  it('forwards the indicatorId query param', async () => {
    await callGet('?indicatorId=ind-9');
    expect(listMeasurementsForBeneficiary).toHaveBeenCalledWith(mockCtx, ID, { indicatorId: 'ind-9' });
  });

  it('maps a service ForbiddenError to 403', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    listMeasurementsForBeneficiary.mockRejectedValue(new ForbiddenError('forbidden'));
    expect((await callGet()).status).toBe(403);
  });
});
