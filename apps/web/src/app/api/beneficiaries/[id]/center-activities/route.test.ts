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

const listCenterActivitiesByCenterService = vi.fn();
vi.mock('@/server/services/center-catalog.service', () => ({
  listCenterActivitiesByCenterService: (...a: unknown[]) => listCenterActivitiesByCenterService(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const params = Promise.resolve({ id: ID });

async function callGet(qs: string): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/beneficiaries/${ID}/center-activities${qs}`), { params });
}

describe('GET /api/beneficiaries/[id]/center-activities', () => {
  beforeEach(() => {
    listCenterActivitiesByCenterService.mockReset().mockResolvedValue([{ id: 'a1' }]);
  });

  it('returns the activities (200) for the given center', async () => {
    const res = await callGet('?centerId=center-1');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ rows: [{ id: 'a1' }] });
    expect(listCenterActivitiesByCenterService).toHaveBeenCalledWith(mockCtx, ID, 'center-1');
  });

  it('rejects a missing centerId with 400', async () => {
    const res = await callGet('');
    expect(res.status).toBe(400);
    expect(listCenterActivitiesByCenterService).not.toHaveBeenCalled();
  });

  it('maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    listCenterActivitiesByCenterService.mockRejectedValue(new NotFoundError('center'));
    expect((await callGet('?centerId=center-1')).status).toBe(404);
  });
});
