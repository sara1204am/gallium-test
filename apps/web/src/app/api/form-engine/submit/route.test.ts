import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger } as unknown as RequestContext;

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

const consumeRateLimit = vi.fn();
vi.mock('@/server/http/rate-limit', () => ({ consumeRateLimit: (...a: unknown[]) => consumeRateLimit(...a) }));

const submitForm = vi.fn();
vi.mock('@/server/services/form-engine/submit.service', () => ({ submitForm: (...a: unknown[]) => submitForm(...a) }));

const verifyTurnstile = vi.fn();
vi.mock('@/server/services/form-engine/turnstile', () => ({ verifyTurnstile: (...a: unknown[]) => verifyTurnstile(...a) }));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/form-engine/submit', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

const goodBody = { formId: 'form-1', values: { a: 1 } };

describe('POST /api/form-engine/submit', () => {
  beforeEach(() => {
    consumeRateLimit.mockReset().mockResolvedValue(undefined);
    submitForm.mockReset().mockResolvedValue({ id: 'resp-1' });
    verifyTurnstile.mockReset().mockResolvedValue({ ok: true });
  });

  it('submits and returns 200 with the parsed input', async () => {
    const res = await callPost(goodBody);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: 'resp-1' });
    expect(consumeRateLimit).toHaveBeenCalledWith(
      mockCtx.redis, expect.objectContaining({ name: 'form-engine-submit' }), 'user-1:form-1',
    );
    expect(submitForm).toHaveBeenCalledWith(mockCtx, 'user-1', {
      formId: 'form-1', values: { a: 1 }, recordId: null, recordModel: null,
    });
  });

  it('rejects unknown fields (.strict) with 400', async () => {
    const res = await callPost({ ...goodBody, bogus: true });
    expect(res.status).toBe(400);
    expect(submitForm).not.toHaveBeenCalled();
  });

  it('returns 400 when Turnstile verification fails (no submit)', async () => {
    verifyTurnstile.mockResolvedValue({ ok: false, errorCodes: ['bad'] });
    const res = await callPost(goodBody);
    expect(res.status).toBe(400);
    expect(submitForm).not.toHaveBeenCalled();
  });

  it('maps a service ForbiddenError to 403', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    submitForm.mockRejectedValue(new ForbiddenError('form_access_denied'));
    expect((await callPost(goodBody)).status).toBe(403);
  });
});
