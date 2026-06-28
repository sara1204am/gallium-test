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

const listEventsBySpecialistService = vi.fn();
vi.mock('@/server/services/activity-event.service', () => ({
  listEventsBySpecialistService: (...a: unknown[]) => listEventsBySpecialistService(...a),
}));

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/activity-events${qs}`), { params: Promise.resolve({}) });
}

describe('GET /api/activity-events', () => {
  beforeEach(() => {
    listEventsBySpecialistService.mockReset();
  });

  it('returns the caller events (200) scoped via service', async () => {
    listEventsBySpecialistService.mockResolvedValue([{ id: 'e1' }]);
    const res = await callGet('?limit=50');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ rows: [{ id: 'e1' }] });
    expect(listEventsBySpecialistService).toHaveBeenCalledWith(mockCtx, { limit: 50 });
  });

  it('rejects an out-of-range limit with 400', async () => {
    const res = await callGet('?limit=99999');
    expect(res.status).toBe(400);
    expect(listEventsBySpecialistService).not.toHaveBeenCalled();
  });

  it('rejects an unknown query param with 400 (.strict)', async () => {
    const res = await callGet('?bogus=1');
    expect(res.status).toBe(400);
  });

  it('maps a thrown service error to 500', async () => {
    listEventsBySpecialistService.mockRejectedValue(new Error('boom'));
    expect((await callGet()).status).toBe(500);
  });
});
