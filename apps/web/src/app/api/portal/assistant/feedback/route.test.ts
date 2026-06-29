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

const submitFeedback = vi.fn();
vi.mock('@/server/services/portal-assistant.service', () => ({
  submitFeedback: (...a: unknown[]) => submitFeedback(...a),
}));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/portal/assistant/feedback', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('POST /api/portal/assistant/feedback', () => {
  beforeEach(() => submitFeedback.mockReset());

  it('stores feedback scoped by beneficiaryId and returns 204', async () => {
    submitFeedback.mockResolvedValue(undefined);
    const res = await callPost({ logId: 'log-1', feedback: 'up' });
    expect(res.status).toBe(204);
    expect(submitFeedback).toHaveBeenCalledWith('log-1', BENEF_ID, 'up');
  });

  it('rejects an invalid feedback value with 400', async () => {
    const res = await callPost({ logId: 'log-1', feedback: 'meh' });
    expect(res.status).toBe(400);
    expect(submitFeedback).not.toHaveBeenCalled();
  });

  it('maps a thrown service error to its status', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    submitFeedback.mockRejectedValueOnce(new NotFoundError('log'));
    expect((await callPost({ logId: 'log-1', feedback: 'down' })).status).toBe(404);
  });
});
