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

const getFaqs = vi.fn();
vi.mock('@/server/services/portal-help.service', () => ({
  getFaqs: (...a: unknown[]) => getFaqs(...a),
}));

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/portal/help/faqs${qs}`), { params: Promise.resolve({}) });
}

describe('GET /api/portal/help/faqs', () => {
  beforeEach(() => getFaqs.mockReset());

  it('returns FAQs filtered by category', async () => {
    getFaqs.mockResolvedValue([{ id: 'faq-1' }]);
    const res = await callGet('?categoryCt=billing');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ faqs: [{ id: 'faq-1' }] });
    expect(getFaqs).toHaveBeenCalledWith(mockCtx, { categoryCt: 'billing' });
  });

  it('returns 400 on an invalid query (categoryCt too long)', async () => {
    const res = await callGet(`?categoryCt=${'x'.repeat(51)}`);
    expect(res.status).toBe(400);
    expect(getFaqs).not.toHaveBeenCalled();
  });

  it('maps a thrown service error to its status', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    getFaqs.mockRejectedValueOnce(new ForbiddenError('forbidden'));
    expect((await callGet()).status).toBe(403);
  });
});
