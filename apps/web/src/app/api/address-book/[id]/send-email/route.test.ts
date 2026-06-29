import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// ── harness mocks (mirrors app/api/**/route.test.ts) ──────────────────────────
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

const getContact = vi.fn();
const addCommsLog = vi.fn();
vi.mock('@/server/services/address-book.service', () => ({
  getContact: (...a: unknown[]) => getContact(...a),
  addCommsLog: (...a: unknown[]) => addCommsLog(...a),
}));

const send = vi.fn();
vi.mock('@/server/mailer', () => ({ send: (...a: unknown[]) => send(...a) }));

const ID = '11111111-1111-1111-1111-111111111111';
const params = Promise.resolve({ id: ID });

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/address-book/${ID}/send-email`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params });
}

const validBody = { to: 'ada@example.com', subject: 'Hi', body: 'Hello there' };

describe('POST /api/address-book/[id]/send-email', () => {
  beforeEach(() => {
    getContact.mockReset().mockResolvedValue({ id: ID });
    addCommsLog.mockReset().mockResolvedValue(undefined);
    send.mockReset().mockResolvedValue({ delivered: true });
  });

  it('sends the email, logs it, and returns 204', async () => {
    const res = await callPost(validBody);
    expect(res.status).toBe(204);
    expect(getContact).toHaveBeenCalledWith(mockCtx, ['admin'], ID);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ to: 'ada@example.com', subject: 'Hi' }));
    expect(addCommsLog).toHaveBeenCalledWith(mockCtx, ['admin'], 'user-1', ID, expect.objectContaining({ actionType: 'email' }));
  });

  it('rejects an invalid recipient with 400 and never sends', async () => {
    const res = await callPost({ ...validBody, to: 'not-an-email' });
    expect(res.status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });

  it('maps a contact NotFoundError to 404 before sending', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    getContact.mockRejectedValue(new NotFoundError('contact'));
    expect((await callPost(validBody)).status).toBe(404);
    expect(send).not.toHaveBeenCalled();
  });
});
