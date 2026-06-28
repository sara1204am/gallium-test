import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// ── harness mocks (mirrors app/api/**/route.test.ts) ──────────────────────────
const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

// withAuth passthrough mapping thrown typed errors like the real wrapper.
// `assertSyncV2` is re-exported from with-auth — stub it to "proceed" (null).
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

const applyOp = vi.fn();
vi.mock('@/server/services/sync.service', () => ({
  applyOp: (...a: unknown[]) => applyOp(...a),
}));

const validOp = {
  opId: 'op-12345678',
  entityType: 'beneficiary',
  entityId: 'ben-1',
  kind: 'update',
  fields: { firstName: 'Ada' },
  baseVersion: 1,
  authoredAt: 1700000000000,
};

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/sync/push', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('POST /api/sync/push', () => {
  beforeEach(() => {
    applyOp.mockReset();
  });

  it('applies each op and returns the outcomes (200)', async () => {
    applyOp.mockResolvedValue({ opId: 'op-12345678', result: 'applied', entityId: 'ben-1' });
    const res = await callPost({ ops: [validOp] });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      outcomes: [{ opId: 'op-12345678', result: 'applied', entityId: 'ben-1' }],
    });
    expect(applyOp).toHaveBeenCalledTimes(1);
  });

  it('rejects an invalid body (.strict / min ops) with 400', async () => {
    const res = await callPost({ ops: [] });
    expect(res.status).toBe(400);
    expect(applyOp).not.toHaveBeenCalled();
  });

  it('captures a per-op failure as an error outcome (still 200)', async () => {
    applyOp.mockRejectedValue(new Error('boom'));
    const res = await callPost({ ops: [validOp] });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      outcomes: [{ opId: 'op-12345678', result: 'error', message: 'boom', entityId: 'ben-1' }],
    });
  });
});
