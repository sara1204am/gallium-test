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

const listEngagementsService = vi.fn();
const subscribeEngagementService = vi.fn();
vi.mock('@/server/services/engagement.service', () => ({
  listEngagementsService: (...a: unknown[]) => listEngagementsService(...a),
  subscribeEngagementService: (...a: unknown[]) => subscribeEngagementService(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const params = Promise.resolve({ id: ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/beneficiaries/${ID}/engagements`), { params });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/beneficiaries/${ID}/engagements`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params });
}

describe('GET/POST /api/beneficiaries/[id]/engagements', () => {
  beforeEach(() => {
    listEngagementsService.mockReset().mockResolvedValue([{ id: 'e-1' }]);
    subscribeEngagementService.mockReset().mockResolvedValue({ id: 'e-2' });
  });

  it('GET lists engagements (200)', async () => {
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ rows: [{ id: 'e-1' }] });
    expect(listEngagementsService).toHaveBeenCalledWith(mockCtx, ID);
  });

  it('POST subscribes to a pathway (201)', async () => {
    const res = await callPost({ pathwayId: 'pw-1', notes: 'go' });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: 'e-2' });
    expect(subscribeEngagementService).toHaveBeenCalledWith(mockCtx, ID, { pathwayId: 'pw-1', notes: 'go' });
  });

  it('POST rejects a missing pathwayId with 400', async () => {
    const res = await callPost({ notes: 'go' });
    expect(res.status).toBe(400);
    expect(subscribeEngagementService).not.toHaveBeenCalled();
  });

  it('POST maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    subscribeEngagementService.mockRejectedValue(new NotFoundError('beneficiary'));
    expect((await callPost({ pathwayId: 'pw-1' })).status).toBe(404);
  });
});
