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

const checkPortalAssistantRate = vi.fn();
vi.mock('@/server/auth/rate-limit', () => ({
  checkPortalAssistantRate: (...a: unknown[]) => checkPortalAssistantRate(...a),
}));

const chat = vi.fn();
vi.mock('@/server/services/portal-assistant.service', () => ({
  chat: (...a: unknown[]) => chat(...a),
}));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/portal/assistant/chat', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('POST /api/portal/assistant/chat', () => {
  beforeEach(() => {
    checkPortalAssistantRate.mockReset().mockResolvedValue(undefined);
    chat.mockReset();
  });

  it('returns the chat answer scoped by beneficiaryId (200)', async () => {
    chat.mockResolvedValue({ answer: 'hi' });
    const res = await callPost({ message: 'hello' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ answer: 'hi' });
    expect(checkPortalAssistantRate).toHaveBeenCalledWith(BENEF_ID);
    expect(chat).toHaveBeenCalledWith(BENEF_ID, 'hello', []);
  });

  it('short-circuits with 429 when rate-limited', async () => {
    const { RateLimitError } = await import('@/server/http/errors');
    checkPortalAssistantRate.mockRejectedValue(new RateLimitError(60));
    const res = await callPost({ message: 'hello' });
    expect(res.status).toBe(429);
    expect(chat).not.toHaveBeenCalled();
  });

  it('rejects an invalid body with 400', async () => {
    const res = await callPost({ message: '' });
    expect(res.status).toBe(400);
    expect(chat).not.toHaveBeenCalled();
  });
});
