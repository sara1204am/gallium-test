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

vi.mock('@/server/redis', () => ({ redis: {} }));
const consumeRateLimit = vi.fn();
vi.mock('@/server/http/rate-limit', () => ({ consumeRateLimit: (...a: unknown[]) => consumeRateLimit(...a) }));
const cachedComplete = vi.fn();
vi.mock('@/server/ai/reports-ai-cache', () => ({ cachedComplete: (...a: unknown[]) => cachedComplete(...a) }));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/reports/wizard/ai-suggest-columns', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

const validAi = {
  refinedColumns: [{ key: 'amount', label: 'Amount', type: 'currency' }],
  calculatedColumns: [{ key: 'tax', label: 'Tax', type: 'currency', expression: 'amount*0.16' }],
};
const goodBody = {
  columns: [{ key: 'amount', label: 'Amount', type: 'number' }],
  sampleData: [{ amount: 100 }],
};

describe('POST /api/reports/wizard/ai-suggest-columns', () => {
  beforeEach(() => {
    consumeRateLimit.mockReset().mockResolvedValue(undefined);
    cachedComplete.mockReset().mockResolvedValue(JSON.stringify(validAi));
  });

  it('returns the validated suggestions (200)', async () => {
    const res = await callPost(goodBody);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(validAi);
    expect(cachedComplete).toHaveBeenCalledWith(expect.objectContaining({ feature: 'reports:column-suggest' }));
  });

  it('400 when required fields are missing', async () => {
    const res = await callPost({ columns: [] });
    expect(res.status).toBe(400);
    expect(cachedComplete).not.toHaveBeenCalled();
  });

  it('500 when AI output fails the schema', async () => {
    cachedComplete.mockResolvedValue(JSON.stringify({ refinedColumns: 'nope' }));
    const res = await callPost(goodBody);
    expect(res.status).toBe(500);
  });

  it('500 when the AI call throws', async () => {
    cachedComplete.mockRejectedValue(new Error('down'));
    const res = await callPost(goodBody);
    expect(res.status).toBe(500);
  });
});
