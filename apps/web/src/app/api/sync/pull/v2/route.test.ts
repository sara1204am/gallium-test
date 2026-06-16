/**
 * Tests for GET /api/sync/pull/v2 — the V2 pull envelope + stale-cursor flag.
 *
 * Mocks:
 *  - @/server/http/with-auth (withAuth passthrough + assertSyncV2 no-op gate)
 *  - @/server/http/context (buildContext, extractIp)
 *  - @/server/services/sync.service (pullBeneficiariesService)
 *
 * Covers:
 *  1. 200 envelope: pages[].entityType, items mapped (lastSyncedAt → ISO), syncVersion.
 *  2. syncRequired=true when the cursor is older than the 7-day horizon.
 *  3. syncRequired=false for a recent / absent cursor.
 *  4. unsupported entity types return an empty page (engine no-op, not 404).
 *  5. 400 when no valid entity types are requested.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = {
  requestId: 'test-request-id',
  ip: '127.0.0.1',
  prisma: {},
  redis: {},
  logger: mockLogger,
  user: undefined as { id: string; email: string; roles: string[]; officeIds: string[] } | undefined,
};

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

vi.mock('@/server/http/with-auth', () => {
  const requireAuth = vi.fn().mockResolvedValue({
    sub: 'user-1', email: 'test@example.com', roles: ['viewer'], officeIds: ['office-1'],
  });
  // biome-ignore lint/suspicious/noExplicitAny: test-only passthrough wrapper
  const withAuth = (handler: any) => async (req: any, routeCtx?: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError, ValidationError } = await import('@/server/http/errors');
    const { ZodError } = await import('zod');
    try {
      const claims = await requireAuth(req);
      const ctx = { ...mockCtx, user: { id: claims.sub, email: claims.email, roles: claims.roles, officeIds: claims.officeIds } };
      const params = routeCtx?.params ? await routeCtx.params : {};
      return await handler({ req, ctx, claims, params });
    } catch (e) {
      if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { requireAuth, withAuth, assertSyncV2: vi.fn(() => undefined) };
});

const pullBeneficiariesService = vi.fn();
vi.mock('@/server/services/sync.service', () => ({ pullBeneficiariesService }));

async function callGet(query: string): Promise<Response> {
  const { GET } = await import('./route');
  const req = new NextRequest(`http://localhost/api/sync/pull/v2?${query}`);
  return GET(req, { params: Promise.resolve({}) });
}

describe('GET /api/sync/pull/v2', () => {
  beforeEach(() => {
    pullBeneficiariesService.mockReset();
    pullBeneficiariesService.mockResolvedValue({
      items: [
        { id: 'b1', version: 3, lastSyncedAt: new Date('2026-06-10T00:00:00.000Z'), data: { firstName: 'Ana' } },
        { id: 'b2', version: 1, lastSyncedAt: null, data: { firstName: 'Luis' } },
      ],
      cursor: '2026-06-10T00:00:00.000Z',
      hasMore: false,
    });
  });

  it('returns the V2 envelope with a mapped beneficiary page', async () => {
    const res = await callGet('entityTypes=beneficiary&limit=200');
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.syncVersion).toBe(2);
    expect(typeof body.serverTime).toBe('number');
    expect(body.pages).toHaveLength(1);
    const page = body.pages[0];
    expect(page.entityType).toBe('beneficiary');
    expect(page.hasMore).toBe(false);
    expect(page.cursor).toBe('2026-06-10T00:00:00.000Z');
    expect(page.items[0]).toEqual({
      id: 'b1', version: 3, lastSyncedAt: '2026-06-10T00:00:00.000Z', data: { firstName: 'Ana' },
    });
    // Null lastSyncedAt falls back to the epoch ISO so the client can parse it.
    expect(page.items[1].lastSyncedAt).toBe('1970-01-01T00:00:00.000Z');
  });

  it('flags syncRequired when the cursor is older than the 7-day horizon', async () => {
    const stale = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();
    const res = await callGet(`entityTypes=beneficiary&cursor[beneficiary]=${encodeURIComponent(stale)}`);
    const body = await res.json();
    expect(body.syncRequired).toBe(true);
  });

  it('does not flag syncRequired for a recent cursor', async () => {
    const recent = new Date(Date.now() - 60 * 1000).toISOString();
    const res = await callGet(`entityTypes=beneficiary&cursor[beneficiary]=${encodeURIComponent(recent)}`);
    const body = await res.json();
    expect(body.syncRequired).toBe(false);
  });

  it('does not flag syncRequired when no cursor is supplied (fresh client)', async () => {
    const res = await callGet('entityTypes=beneficiary');
    const body = await res.json();
    expect(body.syncRequired).toBe(false);
  });

  it('returns an empty page for entity types with no pull service yet', async () => {
    const res = await callGet('entityTypes=dms');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.pages[0]).toEqual({ entityType: 'dms', items: [], cursor: null, hasMore: false });
    expect(pullBeneficiariesService).not.toHaveBeenCalled();
  });

  it('400s when no valid entity types are requested', async () => {
    const res = await callGet('entityTypes=not-a-type');
    expect(res.status).toBe(400);
  });
});
