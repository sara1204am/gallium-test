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

const listEnrollmentsService = vi.fn();
const enrollService = vi.fn();
vi.mock('@/server/services/center-enrollment.service', () => ({
  listEnrollmentsService: (...a: unknown[]) => listEnrollmentsService(...a),
  enrollService: (...a: unknown[]) => enrollService(...a),
}));

const BID = 'ben-1';
const params = Promise.resolve({ id: BID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/beneficiaries/${BID}/enrollments`), { params });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/beneficiaries/${BID}/enrollments`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params });
}

describe('GET/POST /api/beneficiaries/[id]/enrollments', () => {
  beforeEach(() => {
    listEnrollmentsService.mockReset();
    enrollService.mockReset();
  });

  it('GET lists the beneficiary enrollments (200)', async () => {
    listEnrollmentsService.mockResolvedValue([{ id: 'enr-1' }]);
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ rows: [{ id: 'enr-1' }] });
    expect(listEnrollmentsService).toHaveBeenCalledWith(mockCtx, BID);
  });

  it('POST enrolls (201) scoped to the beneficiary id', async () => {
    enrollService.mockResolvedValue({ id: 'enr-1' });
    const res = await callPost({ centerId: 'ctr-1' });
    expect(res.status).toBe(201);
    expect(enrollService).toHaveBeenCalledWith(mockCtx, BID, { centerId: 'ctr-1' });
  });

  it('POST rejects a body missing centerId with 400', async () => {
    const res = await callPost({ notes: 'x' });
    expect(res.status).toBe(400);
    expect(enrollService).not.toHaveBeenCalled();
  });

  it('POST maps a thrown ConflictError to 409 (already enrolled)', async () => {
    const { ConflictError } = await import('@/server/http/errors');
    enrollService.mockRejectedValue(new ConflictError('already_enrolled'));
    expect((await callPost({ centerId: 'ctr-1' })).status).toBe(409);
  });
});
