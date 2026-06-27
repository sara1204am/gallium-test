import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

// ── harness mocks (mirrors app/api/**/route.test.ts) ──────────────────────────
const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = {
  requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger,
  user: { id: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: ['office-1'] },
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

const checkAiUserRate = vi.fn();
vi.mock('@/server/auth/rate-limit', () => ({ checkAiUserRate: (...a: unknown[]) => checkAiUserRate(...a) }));

const globalSemanticSearch = vi.fn();
vi.mock('@/server/services/search.service', () => ({
  globalSemanticSearch: (...a: unknown[]) => globalSemanticSearch(...a),
}));

const enforce = vi.fn();
vi.mock('@/server/auth/acl', () => ({ enforce: (...a: unknown[]) => enforce(...a) }));

vi.mock('@/server/auth/office-scope', () => ({
  createOfficeScopeResolver: vi.fn(() => vi.fn().mockResolvedValue(undefined)),
}));

const selectProviders = vi.fn();
vi.mock('@/server/lib/search/registry', () => ({
  parseTypesParam: vi.fn(() => null),
  selectProviders: (...a: unknown[]) => selectProviders(...a),
}));

const readSearchCache = vi.fn();
const writeSearchCache = vi.fn();
vi.mock('@/server/lib/search-cache', () => ({
  readSearchCache: (...a: unknown[]) => readSearchCache(...a),
  writeSearchCache: (...a: unknown[]) => writeSearchCache(...a),
  searchCacheKey: vi.fn(() => 'cache-key'),
}));

vi.mock('@/server/lib/search/telemetry', () => ({
  logSearchQuery: vi.fn(),
  logSemanticUsed: vi.fn(),
}));

const getRuntimeValue = vi.fn();
vi.mock('@/server/system-settings/runtime', () => ({
  getRuntimeValue: (...a: unknown[]) => getRuntimeValue(...a),
  getRuntimeSettings: vi.fn(async () => ({ get: (_k: string, d: number) => d })),
}));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/search', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}
async function callGet(q: string): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/search?q=${encodeURIComponent(q)}`), { params: Promise.resolve({}) });
}

describe('POST /api/search', () => {
  beforeEach(() => {
    checkAiUserRate.mockReset().mockResolvedValue(undefined);
    globalSemanticSearch.mockReset();
  });

  it('runs the semantic search and returns 200 with capped limit', async () => {
    globalSemanticSearch.mockResolvedValue({ results: [{ id: 'r1' }] });
    const res = await callPost({ q: 'hello', limit: 100 });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ results: [{ id: 'r1' }] });
    // 100 capped to the search_max_limit default (50).
    expect(globalSemanticSearch).toHaveBeenCalledWith(mockCtx, ['admin'], expect.objectContaining({ limit: 50 }));
  });

  it('rejects an invalid body (empty q) with 400', async () => {
    const res = await callPost({ q: '' });
    expect(res.status).toBe(400);
    expect(globalSemanticSearch).not.toHaveBeenCalled();
  });

  it('maps an AI upstream failure to 502', async () => {
    globalSemanticSearch.mockRejectedValue(new Error('openai timeout'));
    const res = await callPost({ q: 'hello' });
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: { code: 'ai_upstream' } });
  });

  it('maps a generic failure to 500', async () => {
    globalSemanticSearch.mockRejectedValue(new Error('boom'));
    const res = await callPost({ q: 'hello' });
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: { code: 'internal' } });
  });
});

describe('GET /api/search (quick search)', () => {
  beforeEach(() => {
    getRuntimeValue.mockReset().mockResolvedValue(2); // search_min_chars / ttl
    readSearchCache.mockReset();
    writeSearchCache.mockReset().mockResolvedValue(undefined);
    selectProviders.mockReset().mockReturnValue([]);
    enforce.mockReset().mockResolvedValue(true);
  });

  it('returns an empty response below the minimum query length', async () => {
    getRuntimeValue.mockResolvedValue(2);
    const res = await callGet('a');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      beneficiaries: [], documents: [], forms: [], reports: [], offices: [], users: [],
    });
    expect(readSearchCache).not.toHaveBeenCalled();
  });

  it('serves a cached quick-search response', async () => {
    const cached = { beneficiaries: [{ id: 'b1' }], documents: [], forms: [], reports: [], offices: [], users: [] };
    readSearchCache.mockResolvedValue(cached);
    const res = await callGet('ada');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(cached);
    expect(writeSearchCache).not.toHaveBeenCalled();
  });

  it('runs providers and caches when there is no cache hit', async () => {
    readSearchCache.mockResolvedValue(null);
    const provider = {
      type: 'beneficiaries', permission: 'beneficiary', scopeResource: undefined,
      search: vi.fn().mockResolvedValue([{ id: 'b1' }]),
    };
    selectProviders.mockReturnValue([provider]);
    const res = await callGet('ada');
    expect(res.status).toBe(200);
    const out = (await res.json()) as { beneficiaries: unknown[] };
    expect(out.beneficiaries).toEqual([{ id: 'b1' }]);
    expect(writeSearchCache).toHaveBeenCalled();
  });
});
