import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const prisma = {
  ai_prompt_log: { aggregate: vi.fn(), groupBy: vi.fn() },
};
const mockCtx = {
  requestId: 'test-request-id', ip: '127.0.0.1', prisma, redis: {}, logger: mockLogger,
} as unknown as RequestContext;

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

const enforce = vi.fn();
vi.mock('@/server/auth/acl', () => ({ enforce: (...a: unknown[]) => enforce(...a) }));

const resolveOfficeScope = vi.fn();
const narrowOfficeScope = vi.fn();
vi.mock('@/server/auth/office-scope', () => ({
  resolveOfficeScope: (...a: unknown[]) => resolveOfficeScope(...a),
  narrowOfficeScope: (...a: unknown[]) => narrowOfficeScope(...a),
}));

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/admin/import/ai-usage${qs}`), {
    params: Promise.resolve({}),
  });
}

describe('GET /api/admin/import/ai-usage', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    resolveOfficeScope.mockReset().mockResolvedValue(undefined); // admin: no office filter
    narrowOfficeScope.mockReset().mockReturnValue(undefined);
    prisma.ai_prompt_log.aggregate.mockReset().mockResolvedValue({
      _count: { _all: 7 }, _sum: { inputTokens: 100, outputTokens: 50 },
    });
    prisma.ai_prompt_log.groupBy.mockReset().mockResolvedValue([
      { feature: 'map', model: 'claude', status: 'ok', _count: { _all: 7 }, _sum: { inputTokens: 100, outputTokens: 50 } },
    ]);
  });

  it('returns aggregated usage (200) with parsed days', async () => {
    const res = await callGet('?days=7');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ days: 7, totalCalls: 7, totalInputTokens: 100, totalOutputTokens: 50 });
    expect(body.byFeature).toHaveLength(1);
    expect(prisma.ai_prompt_log.aggregate).toHaveBeenCalled();
  });

  it('short-circuits with empty totals when office scope narrows to []', async () => {
    narrowOfficeScope.mockReturnValue([]);
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      days: 30, totalCalls: 0, totalInputTokens: 0, totalOutputTokens: 0, byFeature: [],
    });
    expect(prisma.ai_prompt_log.aggregate).not.toHaveBeenCalled();
  });

  it('rejects an out-of-range days query (>365) with 400', async () => {
    const res = await callGet('?days=9999');
    expect(res.status).toBe(400);
    expect(enforce).not.toHaveBeenCalledTimes(0); // enforce runs before parse; just assert no aggregate
    expect(prisma.ai_prompt_log.aggregate).not.toHaveBeenCalled();
  });

  it('maps an ACL denial to 403', async () => {
    enforce.mockResolvedValue(false);
    expect((await callGet()).status).toBe(403);
  });
});
