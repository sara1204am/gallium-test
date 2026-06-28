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

const listInboxService = vi.fn();
const sendMessageService = vi.fn();
vi.mock('@/server/services/inbox.service', () => ({
  listInboxService: (...a: unknown[]) => listInboxService(...a),
  sendMessageService: (...a: unknown[]) => sendMessageService(...a),
}));

function callGet(qs: string): Promise<Response> {
  return import('./route').then(({ GET }) =>
    GET(new NextRequest(`http://localhost/api/inbox${qs}`), { params: Promise.resolve({}) }),
  );
}
function callPost(body: unknown): Promise<Response> {
  return import('./route').then(({ POST }) =>
    POST(new NextRequest('http://localhost/api/inbox', {
      method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
    }), { params: Promise.resolve({}) }),
  );
}

describe('/api/inbox', () => {
  beforeEach(() => {
    listInboxService.mockReset();
    sendMessageService.mockReset();
  });

  it('GET lists the requested box (200)', async () => {
    listInboxService.mockResolvedValue([{ id: 'm1' }]);
    const res = await callGet('?box=sent');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ rows: [{ id: 'm1' }] });
    expect(listInboxService).toHaveBeenCalledWith(mockCtx, 'sent');
  });

  it('GET 400 on an invalid box', async () => {
    const res = await callGet('?box=trash');
    expect(res.status).toBe(400);
    expect(listInboxService).not.toHaveBeenCalled();
  });

  it('POST sends a message (201)', async () => {
    sendMessageService.mockResolvedValue({ id: 'm2' });
    const res = await callPost({ toUserId: 'u2', subject: 'Hi', body: 'Hello' });
    expect(res.status).toBe(201);
  });

  it('POST 400 on a missing subject', async () => {
    const res = await callPost({ toUserId: 'u2', body: 'Hello' });
    expect(res.status).toBe(400);
    expect(sendMessageService).not.toHaveBeenCalled();
  });
});
