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

const getBroadcastDetail = vi.fn();
const setBroadcastStatus = vi.fn();
vi.mock('@/server/services/report-broadcasting.service', () => ({
  getBroadcastDetail: (...a: unknown[]) => getBroadcastDetail(...a),
  setBroadcastStatus: (...a: unknown[]) => setBroadcastStatus(...a),
}));

const ID = 'bc-1';
const params = Promise.resolve({ id: ID });
async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/reports/broadcasting/${ID}`), { params });
}
async function callPatch(body: unknown): Promise<Response> {
  const { PATCH } = await import('./route');
  const req = new NextRequest(`http://localhost/api/reports/broadcasting/${ID}`, {
    method: 'PATCH', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PATCH(req, { params });
}

describe('GET/PATCH /api/reports/broadcasting/[id]', () => {
  beforeEach(() => {
    getBroadcastDetail.mockReset();
    setBroadcastStatus.mockReset();
  });

  it('GET returns the broadcast detail (200)', async () => {
    getBroadcastDetail.mockResolvedValue({ id: ID, status: 'running' });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: ID, status: 'running' });
    expect(getBroadcastDetail).toHaveBeenCalledWith(ID);
  });

  it('PATCH updates the status (200)', async () => {
    setBroadcastStatus.mockResolvedValue({ id: ID, status: 'paused' });
    const res = await callPatch({ status: 'paused' });
    expect(res.status).toBe(200);
    expect(setBroadcastStatus).toHaveBeenCalledWith(ID, 'paused');
  });

  it('PATCH rejects an invalid status with 400', async () => {
    const res = await callPatch({ status: 'running' });
    expect(res.status).toBe(400);
    expect(setBroadcastStatus).not.toHaveBeenCalled();
  });
});
