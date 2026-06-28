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

const listEventsByBeneficiaryService = vi.fn();
const logEventService = vi.fn();
vi.mock('@/server/services/activity-event.service', () => ({
  listEventsByBeneficiaryService: (...a: unknown[]) => listEventsByBeneficiaryService(...a),
  logEventService: (...a: unknown[]) => logEventService(...a),
}));

const BID = 'ben-1';
const params = Promise.resolve({ id: BID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/beneficiaries/${BID}/activity-events`), { params });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/beneficiaries/${BID}/activity-events`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params });
}

const goodEvent = { activityId: 'act-1', hours: 2 };

describe('GET/POST /api/beneficiaries/[id]/activity-events', () => {
  beforeEach(() => {
    listEventsByBeneficiaryService.mockReset();
    logEventService.mockReset();
  });

  it('GET lists events for the beneficiary (200)', async () => {
    listEventsByBeneficiaryService.mockResolvedValue([{ id: 'e1' }]);
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ rows: [{ id: 'e1' }] });
    expect(listEventsByBeneficiaryService).toHaveBeenCalledWith(mockCtx, BID);
  });

  it('POST logs an event (201)', async () => {
    logEventService.mockResolvedValue({ id: 'e1' });
    const res = await callPost(goodEvent);
    expect(res.status).toBe(201);
    expect(logEventService).toHaveBeenCalledWith(mockCtx, BID, expect.objectContaining(goodEvent));
  });

  it('POST rejects a body missing activityId with 400', async () => {
    const res = await callPost({ hours: 2 });
    expect(res.status).toBe(400);
    expect(logEventService).not.toHaveBeenCalled();
  });

  it('POST maps a thrown NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    logEventService.mockRejectedValue(new NotFoundError('activity'));
    expect((await callPost(goodEvent)).status).toBe(404);
  });
});
