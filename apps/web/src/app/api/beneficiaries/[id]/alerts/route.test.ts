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

const listBeneficiaryAlertsService = vi.fn();
const createBeneficiaryAlertService = vi.fn();
vi.mock('@/server/services/beneficiary-alert.service', () => ({
  listBeneficiaryAlertsService: (...a: unknown[]) => listBeneficiaryAlertsService(...a),
  createBeneficiaryAlertService: (...a: unknown[]) => createBeneficiaryAlertService(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const params = Promise.resolve({ id: ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/beneficiaries/${ID}/alerts`), { params });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/beneficiaries/${ID}/alerts`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params });
}

const goodAlert = { title: 'Heads up', content: 'Body text', recipients: [{ type: 'all' }] };

describe('GET/POST /api/beneficiaries/[id]/alerts', () => {
  beforeEach(() => {
    listBeneficiaryAlertsService.mockReset().mockResolvedValue([{ id: 'al-1' }]);
    createBeneficiaryAlertService.mockReset().mockResolvedValue({ id: 'al-2' });
  });

  it('GET lists alerts (200)', async () => {
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ rows: [{ id: 'al-1' }] });
    expect(listBeneficiaryAlertsService).toHaveBeenCalledWith(mockCtx, ID);
  });

  it('POST creates an alert (201) with the parsed input + author', async () => {
    const res = await callPost(goodAlert);
    expect(res.status).toBe(201);
    expect(createBeneficiaryAlertService).toHaveBeenCalledWith(
      mockCtx,
      ID,
      expect.objectContaining({ title: 'Heads up', content: 'Body text' }),
      'user-1',
    );
  });

  it('POST rejects an empty recipients list with 400', async () => {
    const res = await callPost({ title: 'x', content: 'y', recipients: [] });
    expect(res.status).toBe(400);
    expect(createBeneficiaryAlertService).not.toHaveBeenCalled();
  });

  it('POST maps a service ForbiddenError to 403', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    createBeneficiaryAlertService.mockRejectedValue(new ForbiddenError('forbidden'));
    expect((await callPost(goodAlert)).status).toBe(403);
  });
});
