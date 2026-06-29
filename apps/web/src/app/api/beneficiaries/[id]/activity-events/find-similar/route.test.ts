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

const findSimilarService = vi.fn();
vi.mock('@/server/services/activity-event.service', () => ({
  findSimilarService: (...a: unknown[]) => findSimilarService(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const params = Promise.resolve({ id: ID });
const EVENT_DATE = '2026-06-01T10:00:00.000Z';

async function callGet(qs: string): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/beneficiaries/${ID}/activity-events/find-similar${qs}`), { params });
}

describe('GET /api/beneficiaries/[id]/activity-events/find-similar', () => {
  beforeEach(() => {
    findSimilarService.mockReset().mockResolvedValue([{ id: 'e1' }]);
  });

  it('returns matching rows (200) with the parsed args', async () => {
    const res = await callGet(`?activityId=act-1&eventDate=${EVENT_DATE}&hours=2`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ rows: [{ id: 'e1' }] });
    expect(findSimilarService).toHaveBeenCalledWith(mockCtx, ID, 'act-1', new Date(EVENT_DATE), 2);
  });

  it('rejects a missing required param with 400', async () => {
    const res = await callGet(`?activityId=act-1&eventDate=${EVENT_DATE}`);
    expect(res.status).toBe(400);
    expect(findSimilarService).not.toHaveBeenCalled();
  });

  it('rejects a non-datetime eventDate with 400', async () => {
    const res = await callGet('?activityId=act-1&eventDate=not-a-date&hours=2');
    expect(res.status).toBe(400);
    expect(findSimilarService).not.toHaveBeenCalled();
  });

  it('maps a service ForbiddenError to 403', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    findSimilarService.mockRejectedValue(new ForbiddenError('forbidden'));
    expect((await callGet(`?activityId=act-1&eventDate=${EVENT_DATE}&hours=2`)).status).toBe(403);
  });
});
