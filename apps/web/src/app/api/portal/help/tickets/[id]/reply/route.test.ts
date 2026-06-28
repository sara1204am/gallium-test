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

const replyTicket = vi.fn();
vi.mock('@/server/services/portal-help.service', () => ({
  replyTicket: (...a: unknown[]) => replyTicket(...a),
}));

const TICKET_ID = 'ticket-1';
async function callPost(body: unknown, raw = false): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/portal/help/tickets/${TICKET_ID}/reply`, {
    method: 'POST',
    body: raw ? (body as string) : JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({ id: TICKET_ID }) });
}

describe('POST /api/portal/help/tickets/[id]/reply', () => {
  beforeEach(() => replyTicket.mockReset());

  it('replies scoped by ticketId + beneficiaryId and returns 201', async () => {
    replyTicket.mockResolvedValue({ id: 'msg-1' });
    const res = await callPost({ body: 'thanks' });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ message: { id: 'msg-1' } });
    expect(replyTicket).toHaveBeenCalledWith(mockCtx, TICKET_ID, BENEF_ID, 'thanks');
  });

  it('returns 400 on invalid JSON', async () => {
    const res = await callPost('{not json', true);
    expect(res.status).toBe(400);
    expect(replyTicket).not.toHaveBeenCalled();
  });

  it('returns 400 when body is empty', async () => {
    const res = await callPost({ body: '' });
    expect(res.status).toBe(400);
    expect(replyTicket).not.toHaveBeenCalled();
  });

  it('maps a thrown service error to its status', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    replyTicket.mockRejectedValueOnce(new NotFoundError('ticket'));
    expect((await callPost({ body: 'hi' })).status).toBe(404);
  });
});
