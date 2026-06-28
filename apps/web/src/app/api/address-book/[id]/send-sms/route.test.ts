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

const getContact = vi.fn();
const addCommsLog = vi.fn();
vi.mock('@/server/services/address-book.service', () => ({
  getContact: (...a: unknown[]) => getContact(...a),
  addCommsLog: (...a: unknown[]) => addCommsLog(...a),
}));
const sendSms = vi.fn();
vi.mock('@/server/services/sms.service', () => ({ sendSms: (...a: unknown[]) => sendSms(...a) }));

const ID = 'contact-1';
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/address-book/${ID}/send-sms`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({ id: ID }) });
}

const goodBody = { to: '+15551234567', body: 'hello' };

describe('POST /api/address-book/[id]/send-sms', () => {
  beforeEach(() => {
    getContact.mockReset().mockResolvedValue({ id: ID });
    addCommsLog.mockReset().mockResolvedValue(undefined);
    sendSms.mockReset().mockResolvedValue({ delivered: true });
  });

  it('sends the SMS, logs it, and returns 204', async () => {
    const res = await callPost(goodBody);
    expect(res.status).toBe(204);
    expect(getContact).toHaveBeenCalledWith(mockCtx, ['admin'], ID);
    expect(sendSms).toHaveBeenCalledWith({ to: goodBody.to, body: goodBody.body });
    expect(addCommsLog).toHaveBeenCalledWith(mockCtx, ['admin'], 'user-1', ID, {
      actionType: 'sms', direction: 'outbound', body: goodBody.body,
    });
  });

  it('rejects a body that is too short with 400 (never sends)', async () => {
    const res = await callPost({ to: 'x', body: '' });
    expect(res.status).toBe(400);
    expect(sendSms).not.toHaveBeenCalled();
  });

  it('returns 400 on a non-JSON body', async () => {
    const { POST } = await import('./route');
    const req = new NextRequest(`http://localhost/api/address-book/${ID}/send-sms`, {
      method: 'POST', body: 'not json', headers: { 'content-type': 'application/json' },
    });
    expect((await POST(req, { params: Promise.resolve({ id: ID }) })).status).toBe(400);
  });

  it('maps a contact NotFoundError to 404 (never sends)', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    getContact.mockRejectedValueOnce(new NotFoundError('contact'));
    expect((await callPost(goodBody)).status).toBe(404);
    expect(sendSms).not.toHaveBeenCalled();
  });
});
