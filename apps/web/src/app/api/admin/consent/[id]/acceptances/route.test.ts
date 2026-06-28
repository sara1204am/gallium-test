import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

// ── harness mocks (mirrors app/api/**/route.test.ts) ──────────────────────────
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

const listAcceptancesService = vi.fn();
vi.mock('@/server/services/consent.service', () => ({
  listAcceptancesService: (...a: unknown[]) => listAcceptancesService(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const params = Promise.resolve({ id: ID });

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/admin/consent/${ID}/acceptances${qs}`), { params });
}

describe('GET /api/admin/consent/[id]/acceptances', () => {
  beforeEach(() => {
    listAcceptancesService.mockReset();
  });

  it('GET lists acceptances (200) with the parsed query', async () => {
    listAcceptancesService.mockResolvedValue({ rows: [{ id: 'x1' }], nextCursor: null });
    const res = await callGet('?subjectType=user');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ rows: [{ id: 'x1' }], nextCursor: null });
    expect(listAcceptancesService).toHaveBeenCalledWith(mockCtx, ID, { subjectType: 'user', limit: 50 });
  });

  it('GET returns an empty page (200) when the query is invalid', async () => {
    const res = await callGet('?subjectType=nope');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ rows: [], nextCursor: null });
    expect(listAcceptancesService).not.toHaveBeenCalled();
  });

  it('GET maps a thrown service error to its status (404)', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    listAcceptancesService.mockRejectedValueOnce(new NotFoundError('agreement'));
    expect((await callGet()).status).toBe(404);
  });
});
