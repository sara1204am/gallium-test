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

const listDonationsService = vi.fn();
const createDonationService = vi.fn();
vi.mock('@/server/services/donation.service', () => ({
  listDonationsService: (...a: unknown[]) => listDonationsService(...a),
  createDonationService: (...a: unknown[]) => createDonationService(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const params = Promise.resolve({ id: ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/beneficiaries/${ID}/donations`), { params });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/beneficiaries/${ID}/donations`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params });
}

const goodDonation = { lines: [{ donationItemId: 'item-1', quantity: 2 }] };

describe('GET/POST /api/beneficiaries/[id]/donations', () => {
  beforeEach(() => {
    listDonationsService.mockReset().mockResolvedValue([{ id: 'd-1' }]);
    createDonationService.mockReset().mockResolvedValue({ id: 'd-2' });
  });

  it('GET lists donations (200)', async () => {
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ rows: [{ id: 'd-1' }] });
    expect(listDonationsService).toHaveBeenCalledWith(mockCtx, ID);
  });

  it('POST creates a donation (201)', async () => {
    const res = await callPost(goodDonation);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: 'd-2' });
    expect(createDonationService).toHaveBeenCalledWith(
      mockCtx,
      ID,
      expect.objectContaining({ lines: [{ donationItemId: 'item-1', quantity: 2 }] }),
    );
  });

  it('POST rejects an empty lines array (.min(1)) with 400', async () => {
    const res = await callPost({ lines: [] });
    expect(res.status).toBe(400);
    expect(createDonationService).not.toHaveBeenCalled();
  });

  it('POST rejects invalid JSON with 400', async () => {
    const { POST } = await import('./route');
    const req = new NextRequest(`http://localhost/api/beneficiaries/${ID}/donations`, {
      method: 'POST', body: 'x', headers: { 'content-type': 'application/json' },
    });
    expect((await POST(req, { params })).status).toBe(400);
  });

  it('POST maps a service ForbiddenError to 403', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    createDonationService.mockRejectedValue(new ForbiddenError('forbidden'));
    expect((await callPost(goodDonation)).status).toBe(403);
  });
});
