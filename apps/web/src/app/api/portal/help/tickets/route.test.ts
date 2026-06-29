import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

const BENEF_ID = 'benef-1111';
const claims = { sub: BENEF_ID, beneficiaryId: BENEF_ID, email: 'b@example.com' };

vi.mock('@/server/http/with-portal-auth', () => {
  // biome-ignore lint/suspicious/noExplicitAny: test harness passthrough.
  const withPortalAuth = (handler: any) => async (req: any, routeCtx?: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError, ValidationError } = await import('@/server/http/errors');
    const { ZodError } = await import('zod');
    try {
      const params = routeCtx?.params ? await routeCtx.params : {};
      return await handler({ req, ctx: mockCtx, claims, params });
    } catch (e) {
      if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { withPortalAuth };
});

const getTickets = vi.fn();
const submitTicket = vi.fn();
vi.mock('@/server/services/portal-help.service', () => ({
  getTickets: (...a: unknown[]) => getTickets(...a),
  submitTicket: (...a: unknown[]) => submitTicket(...a),
}));

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/portal/help/tickets${qs}`), { params: Promise.resolve({}) });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/portal/help/tickets', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

const goodTicket = { subject: 'Need help', body: 'Please assist me with this issue.', priority: 'MEDIUM' };

describe('GET/POST /api/portal/help/tickets', () => {
  beforeEach(() => {
    getTickets.mockReset().mockResolvedValue({ items: [] });
    submitTicket.mockReset().mockResolvedValue({ id: 't-1' });
  });

  it('GET lists tickets scoped by beneficiaryId', async () => {
    const res = await callGet('?page=1');
    expect(res.status).toBe(200);
    expect(getTickets).toHaveBeenCalledWith(mockCtx, BENEF_ID, expect.objectContaining({ page: 1 }));
  });

  it('POST creates a ticket scoped by beneficiaryId and returns 201', async () => {
    const res = await callPost(goodTicket);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ticket: { id: 't-1' } });
    expect(submitTicket).toHaveBeenCalledWith(mockCtx, BENEF_ID, expect.objectContaining({ subject: 'Need help' }));
  });

  it('POST returns 400 when the subject is too short', async () => {
    const res = await callPost({ subject: 'no', body: 'x' });
    expect(res.status).toBe(400);
    expect(submitTicket).not.toHaveBeenCalled();
  });

  it('POST maps a thrown service error to its status', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    submitTicket.mockRejectedValueOnce(new NotFoundError('ticket'));
    expect((await callPost(goodTicket)).status).toBe(404);
  });
});
