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
  return { requireAuth, withAuth, assertSyncV2: vi.fn(() => null) };
});

const resolveConflictService = vi.fn();
vi.mock('@/server/services/sync-conflict.service', () => ({
  resolveConflictService: (...a: unknown[]) => resolveConflictService(...a),
}));

const ID = 'conflict-1';
const params = Promise.resolve({ id: ID });

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/sync/conflicts/${ID}/resolve`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params });
}

describe('POST /api/sync/conflicts/[id]/resolve', () => {
  beforeEach(() => {
    resolveConflictService.mockReset();
  });

  it('resolves and signals a follow-up push for accepted_proposed (200)', async () => {
    resolveConflictService.mockResolvedValue({ conflict: { id: ID }, alreadyResolved: false });
    const res = await callPost({ resolution: 'accepted_proposed', value: 'Grace' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ conflict: { id: ID }, pushFollowup: true });
    expect(resolveConflictService).toHaveBeenCalledWith(mockCtx, ID, 'user-1', 'accepted_proposed');
  });

  it('is idempotent — returns the current state when already resolved', async () => {
    resolveConflictService.mockResolvedValue({ conflict: { id: ID }, alreadyResolved: true });
    const res = await callPost({ resolution: 'kept_current' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ conflict: { id: ID } });
  });

  it('rejects an invalid resolution enum with 400', async () => {
    const res = await callPost({ resolution: 'bogus' });
    expect(res.status).toBe(400);
    expect(resolveConflictService).not.toHaveBeenCalled();
  });
});
