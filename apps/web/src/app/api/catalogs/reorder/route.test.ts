import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// ── harness mocks (mirrors app/api/**/route.test.ts) ──────────────────────────
const $transaction = vi.fn();
const itemUpdate = vi.fn();
const qcInvalidate = vi.fn();
const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = {
  requestId: 'test-request-id',
  ip: '127.0.0.1',
  prisma: {
    catalog_item: { update: (...a: unknown[]) => itemUpdate(...a) },
    $transaction: (...a: unknown[]) => $transaction(...a),
  },
  qc: { invalidate: (...a: unknown[]) => qcInvalidate(...a) },
  redis: {},
  logger: mockLogger,
};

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

async function callPatch(body: unknown): Promise<Response> {
  const { PATCH } = await import('./route');
  const req = new NextRequest('http://localhost/api/catalogs/reorder', {
    method: 'PATCH', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PATCH(req, { params: Promise.resolve({}) });
}

const validBody = {
  catalogId: 'cat-1',
  items: [
    { id: 'it-1', sortOrder: 0 },
    { id: 'it-2', sortOrder: 1 },
  ],
};

describe('PATCH /api/catalogs/reorder', () => {
  beforeEach(() => {
    itemUpdate.mockReset().mockReturnValue('op');
    $transaction.mockReset().mockResolvedValue([{ id: 'it-1', sortOrder: 0 }, { id: 'it-2', sortOrder: 1 }]);
    qcInvalidate.mockReset().mockResolvedValue(undefined);
  });

  it('reorders items in a transaction and returns the count (200)', async () => {
    const res = await callPatch(validBody);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ updated: 2, items: [{ id: 'it-1', sortOrder: 0 }, { id: 'it-2', sortOrder: 1 }] });
    expect(itemUpdate).toHaveBeenCalledTimes(2);
    expect($transaction).toHaveBeenCalledWith(['op', 'op']);
    expect(qcInvalidate).toHaveBeenCalledWith('catalog');
  });

  it('rejects unknown fields (.strict) with 400', async () => {
    const res = await callPatch({ ...validBody, bogus: true });
    expect(res.status).toBe(400);
    expect($transaction).not.toHaveBeenCalled();
  });

  it('rejects a negative sortOrder with 400', async () => {
    const res = await callPatch({ catalogId: 'cat-1', items: [{ id: 'it-1', sortOrder: -1 }] });
    expect(res.status).toBe(400);
    expect($transaction).not.toHaveBeenCalled();
  });
});
