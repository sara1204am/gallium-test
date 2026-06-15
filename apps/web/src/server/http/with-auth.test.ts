/**
 * Smoke tests for the `withAuth` wrapper.
 *
 * The wrapper is the single auth chokepoint for ~158 route handlers.
 * Testing it thoroughly is equivalent to testing auth enforcement on all
 * of them. A representative sample of real route modules is imported in
 * Part 3 to confirm each returns 401 for a no-cookie request without
 * needing to stub individual service layers.
 *
 * Mock boundaries:
 *  - @/server/auth/jwt      → verifyAccessToken
 *  - @/server/auth/revocation (via @/server/redis) → isJtiRevoked
 *  - @/server/redis         → avoid real Redis connection
 *  - @/server/prisma        → avoid real DB connection (freshness check)
 *  - @/server/auth/csrf     → verifyCsrf
 *  - @/server/http/context  → buildContext / extractIp (keep side-effect-free)
 *  - All service/repository imports needed by sampled routes
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// ─── Infrastructure mocks (must be hoisted before any source import) ──────────

// Redis — prevent ioredis from attempting a real connection at module load.
vi.mock('@/server/redis', () => ({
  redis: {
    exists: vi.fn().mockResolvedValue(0),
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue('OK'),
  },
}));

// Prisma — prevent real DB queries; default to "user exists, no password change".
vi.mock('@/server/prisma', () => ({
  prisma: {
    user: {
      findUnique: vi.fn().mockResolvedValue({ passwordChangedAt: null }),
    },
  },
}));

// Prisma replica — some context builders pull this in.
vi.mock('@/server/prisma-replica', () => ({
  prismaReplica: null,
}));

// JWT — mock verifyAccessToken so we control success/failure per test.
const mockVerifyAccessToken = vi.fn();
vi.mock('@/server/auth/jwt', () => ({
  verifyAccessToken: (...args: unknown[]) => mockVerifyAccessToken(...args),
}));

// CSRF — mock verifyCsrf so we control success/failure per test.
const mockVerifyCsrf = vi.fn();
vi.mock('@/server/auth/csrf', () => ({
  verifyCsrf: (...args: unknown[]) => mockVerifyCsrf(...args),
}));

// Revocation — wraps the redis mock; expose isJtiRevoked so we can override.
const mockIsJtiRevoked = vi.fn().mockResolvedValue(false);
vi.mock('@/server/auth/revocation', () => ({
  isJtiRevoked: (...args: unknown[]) => mockIsJtiRevoked(...args),
  revokeJti: vi.fn().mockResolvedValue(undefined),
}));

// Context — keep it lightweight; avoid side-effects (pino child loggers, etc.).
const mockBuildContext = vi.fn();
vi.mock('@/server/http/context', () => ({
  buildContext: (...args: unknown[]) => mockBuildContext(...args),
  extractIp: vi.fn().mockReturnValue('127.0.0.1'),
}));

// Query-cache — pulled in by context.ts.
vi.mock('@/server/query-cache', () => ({
  QueryCache: vi.fn().mockImplementation(() => ({
    get: vi.fn(),
    set: vi.fn(),
    invalidate: vi.fn(),
  })),
}));

// Pino logger — silence output in tests.
vi.mock('@/server/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    child: vi.fn().mockReturnThis(),
  },
}));

// Prisma audit / slow-query AsyncLocalStorage — prevent side-effects.
vi.mock('@/server/prisma-audit', () => ({
  auditContext: { enterWith: vi.fn() },
}));
vi.mock('@/server/prisma-slow-query', () => ({
  queryRequestContext: { enterWith: vi.fn() },
}));

// ── Service / repository mocks needed by the sampled route modules ────────────

vi.mock('@/server/services/beneficiary.service', () => ({
  listBeneficiariesService: vi.fn().mockResolvedValue({ items: [], total: 0 }),
  createBeneficiaryService: vi.fn().mockResolvedValue({ id: 'b1' }),
}));

vi.mock('@/server/services/dms.service', () => ({
  listDmsService: vi.fn().mockResolvedValue({ rows: [], total: 0 }),
  initUpload: vi.fn().mockResolvedValue({ uploadId: 'u1' }),
}));

vi.mock('@/server/services/notification.service', () => ({
  listNotificationsService: vi.fn().mockResolvedValue({ items: [] }),
}));

vi.mock('@/server/services/library.service', () => ({
  listItems: vi.fn().mockResolvedValue({ items: [] }),
  createLinkItem: vi.fn().mockResolvedValue({ id: 'l1' }),
}));

vi.mock('@/server/services/catalog.service', () => ({
  listCatalogsService: vi.fn().mockResolvedValue([]),
  createCatalogService: vi.fn().mockResolvedValue({ id: 'c1' }),
}));

vi.mock('@/server/services/office.service', () => ({
  listOfficesFlatService: vi.fn().mockResolvedValue([]),
  listOfficeTreeService: vi.fn().mockResolvedValue([]),
  createOfficeService: vi.fn().mockResolvedValue({ id: 'o1' }),
}));

// TODO(form-redesign): @/server/services/form.service mock removed in Phase 0 teardown; rebuilt in Phase 7.

vi.mock('@/server/repositories/browser-preset.repository', () => ({
  listPresets: vi.fn().mockResolvedValue([]),
  createPreset: vi.fn().mockResolvedValue({ id: 'p1' }),
  deletePreset: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/server/services/alert.service', () => ({
  listAlertsService: vi.fn().mockResolvedValue({ rows: [], nextCursor: null }),
  createAlertService: vi.fn().mockResolvedValue({ id: 'a1' }),
}));

vi.mock('@/server/services/system-settings.service', () => ({
  getAllSystemSettings: vi.fn().mockResolvedValue({ themes: { defaultId: 'default', mode: 'light', customColors: {} } }),
}));

vi.mock('@/server/services/search.service', () => ({
  globalSemanticSearch: vi.fn().mockResolvedValue({ results: [] }),
}));

vi.mock('@/server/auth/rate-limit', () => ({
  checkAiUserRate: vi.fn().mockResolvedValue(undefined),
}));

// ─── Source imports (after mocks) ─────────────────────────────────────────────

import { withAuth } from './with-auth';
import { ForbiddenError, UnauthorizedError } from './errors';

// ─── Shared test fixtures ─────────────────────────────────────────────────────

const BASE_URL = 'http://localhost/api/test';

/** Valid claims returned by verifyAccessToken on the happy path */
const validClaims = {
  sub: 'user-uuid-1',
  email: 'test@example.com',
  roles: ['viewer'],
  officeIds: ['office-1'],
  iat: Math.floor(Date.now() / 1000) - 60, // issued 60 s ago
  jti: 'jti-abc-123',
  exp: Math.floor(Date.now() / 1000) + 3600,
};

/** Stub context returned by buildContext */
const stubCtx = {
  requestId: 'test-request-id',
  ip: '127.0.0.1',
  prisma: {},
  prismaReplica: null,
  redis: {},
  qc: {},
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() },
  user: undefined as { id: string; email: string; roles: string[]; officeIds: string[] } | undefined,
};

function makeRequest(method = 'GET', cookies = '', extraHeaders: Record<string, string> = {}): NextRequest {
  const headers: Record<string, string> = { cookie: cookies, ...extraHeaders };
  return new NextRequest(BASE_URL, { method, headers });
}

function cookieWith(token: string): string {
  return `ga10_token=${token}`;
}

const csrfToken = 'csrf-test-token-value';
function csrfCookieAndHeader(): { cookies: string; headers: Record<string, string> } {
  return {
    cookies: `ga10_token=valid-token; ga10_csrf=${csrfToken}`,
    headers: { 'x-csrf-token': csrfToken },
  };
}

const noopHandler = vi.fn().mockResolvedValue(
  new Response(JSON.stringify({ ok: true }), { status: 200 }),
);

const defaultRouteCtx = { params: Promise.resolve({}) };

// ─── Part 1 & 2: withAuth wrapper behaviour ───────────────────────────────────

beforeEach(() => {
  vi.clearAllMocks();
  // Reset to a clean context stub each test.
  stubCtx.user = undefined;
  mockBuildContext.mockReturnValue({ ...stubCtx });
  // Default: JWT verification succeeds.
  mockVerifyAccessToken.mockResolvedValue(validClaims);
  // Default: token not revoked.
  mockIsJtiRevoked.mockResolvedValue(false);
  // Default: CSRF passes.
  mockVerifyCsrf.mockReturnValue(undefined);
});

describe('withAuth — no token cookie → 401', () => {
  it('returns 401 when the ga10_token cookie is absent', async () => {
    // No cookie at all → requireAuth throws UnauthorizedError('token_missing').
    // verifyAccessToken is never reached, so no need to stub it differently.
    mockVerifyAccessToken.mockRejectedValue(new UnauthorizedError('token_missing'));

    const handler = withAuth(noopHandler);
    const req = makeRequest('GET', ''); // no cookies
    const res = await handler(req, defaultRouteCtx);

    expect(res.status).toBe(401);
    expect(noopHandler).not.toHaveBeenCalled();
  });
});

describe('withAuth — invalid/garbage token → 401', () => {
  it('returns 401 for a token that fails JWT verification', async () => {
    mockVerifyAccessToken.mockRejectedValue(new UnauthorizedError('token_invalid'));

    const handler = withAuth(noopHandler);
    const req = makeRequest('GET', cookieWith('garbage.token.value'));
    const res = await handler(req, defaultRouteCtx);

    expect(res.status).toBe(401);
    expect(noopHandler).not.toHaveBeenCalled();
  });

  it('returns 401 for an expired token', async () => {
    mockVerifyAccessToken.mockRejectedValue(new UnauthorizedError('token_expired'));

    const handler = withAuth(noopHandler);
    const req = makeRequest('GET', cookieWith('expired.token'));
    const res = await handler(req, defaultRouteCtx);

    expect(res.status).toBe(401);
  });
});

describe('withAuth — revoked jti → 401', () => {
  it('returns 401 when isJtiRevoked returns true', async () => {
    // JWT signature is valid but jti is in the revocation list.
    mockVerifyAccessToken.mockResolvedValue(validClaims);
    mockIsJtiRevoked.mockResolvedValue(true);

    const handler = withAuth(noopHandler);
    const req = makeRequest('GET', cookieWith('revoked-but-valid-token'));
    const res = await handler(req, defaultRouteCtx);

    expect(res.status).toBe(401);
    expect(noopHandler).not.toHaveBeenCalled();
  });
});

describe('withAuth — role check → 403', () => {
  it('returns 403 when caller does not have the required role', async () => {
    // User has only 'viewer'; route requires 'admin'.
    mockVerifyAccessToken.mockResolvedValue({ ...validClaims, roles: ['viewer'] });

    const handler = withAuth(noopHandler, { roles: ['admin'] });
    const req = makeRequest('GET', cookieWith('valid-token'));
    const res = await handler(req, defaultRouteCtx);

    expect(res.status).toBe(403);
    expect(noopHandler).not.toHaveBeenCalled();
  });

  it('passes when the caller has at least one of the required roles (any-of)', async () => {
    mockVerifyAccessToken.mockResolvedValue({ ...validClaims, roles: ['editor', 'viewer'] });

    const handler = withAuth(noopHandler, { roles: ['admin', 'editor'] });
    const { cookies, headers } = csrfCookieAndHeader();
    const req = makeRequest('GET', cookies, headers);
    const res = await handler(req, defaultRouteCtx);

    // handler is a mock that returns 200; wrapper should not block it.
    expect(res.status).toBe(200);
    expect(noopHandler).toHaveBeenCalledOnce();
  });
});

describe('withAuth — CSRF enforcement on mutations', () => {
  it('returns 403 when CSRF header/cookie is missing on a POST', async () => {
    mockVerifyAccessToken.mockResolvedValue(validClaims);
    // verifyCsrf throws ForbiddenError when header is absent.
    mockVerifyCsrf.mockImplementation(() => {
      throw new ForbiddenError('csrf_missing');
    });

    const handler = withAuth(noopHandler); // csrf defaults to true
    // No X-CSRF-Token header, but has the auth cookie.
    const req = makeRequest('POST', cookieWith('valid-token'));
    const res = await handler(req, defaultRouteCtx);

    expect(res.status).toBe(403);
    expect(noopHandler).not.toHaveBeenCalled();
  });

  it('returns 403 when CSRF header does not match the cookie', async () => {
    mockVerifyAccessToken.mockResolvedValue(validClaims);
    mockVerifyCsrf.mockImplementation(() => {
      throw new ForbiddenError('csrf_mismatch');
    });

    const handler = withAuth(noopHandler);
    const req = makeRequest('POST', `ga10_token=valid; ga10_csrf=aaa`, { 'x-csrf-token': 'bbb' });
    const res = await handler(req, defaultRouteCtx);

    expect(res.status).toBe(403);
  });

  it('skips CSRF check for GET requests even when csrf option is true', async () => {
    mockVerifyAccessToken.mockResolvedValue(validClaims);
    // verifyCsrf must NOT be called for GETs.
    mockVerifyCsrf.mockImplementation(() => {
      throw new ForbiddenError('should_not_be_called');
    });

    const handler = withAuth(noopHandler, { csrf: true });
    const req = makeRequest('GET', cookieWith('valid-token'));
    const res = await handler(req, defaultRouteCtx);

    expect(res.status).toBe(200);
    expect(mockVerifyCsrf).not.toHaveBeenCalled();
  });

  it('skips CSRF check entirely when csrf: false is set', async () => {
    mockVerifyAccessToken.mockResolvedValue(validClaims);

    const handler = withAuth(noopHandler, { csrf: false });
    const req = makeRequest('POST', cookieWith('valid-token')); // no CSRF headers
    const res = await handler(req, defaultRouteCtx);

    expect(res.status).toBe(200);
    expect(mockVerifyCsrf).not.toHaveBeenCalled();
    expect(noopHandler).toHaveBeenCalledOnce();
  });
});

describe('withAuth — happy path', () => {
  it('calls the wrapped handler and returns its response (GET)', async () => {
    mockVerifyAccessToken.mockResolvedValue(validClaims);

    const handler = withAuth(noopHandler);
    const req = makeRequest('GET', cookieWith('valid-token'));
    const res = await handler(req, defaultRouteCtx);

    expect(res.status).toBe(200);
    expect(noopHandler).toHaveBeenCalledOnce();
  });

  it('populates ctx.user from claims on the happy path', async () => {
    mockVerifyAccessToken.mockResolvedValue(validClaims);

    let capturedCtx: unknown;
    const capturingHandler = vi.fn().mockImplementation(({ ctx }: { ctx: typeof stubCtx }) => {
      capturedCtx = ctx;
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    const handler = withAuth(capturingHandler);
    const req = makeRequest('GET', cookieWith('valid-token'));
    await handler(req, defaultRouteCtx);

    expect(capturedCtx).toBeDefined();
    // buildContext is mocked; withAuth enriches ctx.user after it returns.
    // The ctx object is the same reference mutated by withAuth.
    const ctx = capturedCtx as { user?: { id: string; email: string; roles: string[]; officeIds: string[] } };
    expect(ctx.user).toEqual({
      id: validClaims.sub,
      email: validClaims.email,
      roles: validClaims.roles,
      officeIds: validClaims.officeIds,
    });
  });

  it('calls the wrapped handler for POST with valid CSRF', async () => {
    mockVerifyAccessToken.mockResolvedValue(validClaims);
    mockVerifyCsrf.mockReturnValue(undefined); // pass

    const handler = withAuth(noopHandler);
    const { cookies, headers } = csrfCookieAndHeader();
    const req = makeRequest('POST', cookies, headers);
    const res = await handler(req, defaultRouteCtx);

    expect(res.status).toBe(200);
    expect(mockVerifyCsrf).toHaveBeenCalledOnce();
    expect(noopHandler).toHaveBeenCalledOnce();
  });

  it('passes resolved params to the handler', async () => {
    mockVerifyAccessToken.mockResolvedValue(validClaims);

    const paramsCapture = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({}), { status: 200 }),
    );
    const handler = withAuth(paramsCapture);
    const expectedParams = { id: 'entity-42' };
    const req = makeRequest('GET', cookieWith('valid-token'));
    await handler(req, { params: Promise.resolve(expectedParams) });

    expect(paramsCapture).toHaveBeenCalledWith(
      expect.objectContaining({ params: expectedParams }),
    );
  });
});

describe('withAuth — freshness check (password rotation)', () => {
  it('returns 401 when the token was issued before a password rotation', async () => {
    // Simulate prisma returning a passwordChangedAt AFTER the token's iat.
    const { prisma: mockPrisma } = await import('@/server/prisma');
    const oldIat = Math.floor(Date.now() / 1000) - 7200; // 2 h ago
    const changedAt = new Date(Date.now() - 3600_000); // 1 h ago — AFTER iat

    mockVerifyAccessToken.mockResolvedValue({ ...validClaims, iat: oldIat });
    // assertTokenStillFresh only reads `passwordChangedAt` (select projection);
    // cast keeps the partial row without restating the full user shape.
    vi.mocked(mockPrisma.user.findUnique).mockResolvedValueOnce({
      passwordChangedAt: changedAt,
    } as never);

    const handler = withAuth(noopHandler);
    const req = makeRequest('GET', cookieWith('stale-token'));
    const res = await handler(req, defaultRouteCtx);

    expect(res.status).toBe(401);
    expect(noopHandler).not.toHaveBeenCalled();
  });

  it('returns 401 when the user is not found in the DB', async () => {
    const { prisma: mockPrisma } = await import('@/server/prisma');
    mockVerifyAccessToken.mockResolvedValue(validClaims);
    vi.mocked(mockPrisma.user.findUnique).mockResolvedValueOnce(null);

    const handler = withAuth(noopHandler);
    const req = makeRequest('GET', cookieWith('valid-token'));
    const res = await handler(req, defaultRouteCtx);

    expect(res.status).toBe(401);
  });
});

// ─── Part 3: sampled real route handlers — 401 on no-cookie request ───────────
//
// All service/repository dependencies are mocked above. Each handler is
// imported AFTER the mocks to ensure the module-level mock hoisting applies.
// Only GET handlers are tested here to avoid CSRF complexity; the wrapper
// test suite above covers CSRF for mutations.
//
// Routes intentionally excluded:
//   - api/reports/**   (explicitly excluded per task)
//   - api/auth/**      (pre-auth; not wrapped with withAuth)
//   - api/health       (public endpoint)
//   - api/i18n         (public endpoint)
//   - api/docs         (OpenAPI spec; public)
//   - api/theme        (public endpoint — does not use withAuth)
// ─────────────────────────────────────────────────────────────────────────────

describe('Sampled route handlers — 401 when no auth cookie', () => {
  /**
   * Build a bare GET request with no cookie at all.
   * The withAuth wrapper inside each handler will fail at requireAuth()
   * before any service is reached.
   */
  function noCookieReq(url: string): NextRequest {
    return new NextRequest(url, { method: 'GET' });
  }

  /** Shared empty params (Next.js App Router convention). */
  const emptyParams = { params: Promise.resolve({}) };

  // For the no-cookie test we want verifyAccessToken to throw because the
  // cookie is genuinely absent — requireAuth reads the cookie first and
  // throws before calling verifyAccessToken.  We reset the mock so the real
  // "missing cookie" path through withAuth is exercised cleanly.
  beforeEach(() => {
    mockVerifyAccessToken.mockRejectedValue(new UnauthorizedError('token_missing'));
  });

  it('GET /api/beneficiaries → 401', async () => {
    const { GET } = await import('@/app/api/beneficiaries/route');
    const res = await GET(noCookieReq('http://localhost/api/beneficiaries'), emptyParams);
    expect(res.status).toBe(401);
  });

  it('GET /api/dms → 401', async () => {
    const { GET } = await import('@/app/api/dms/route');
    const res = await GET(noCookieReq('http://localhost/api/dms'), emptyParams);
    expect(res.status).toBe(401);
  });

  it('GET /api/notifications → 401', async () => {
    const { GET } = await import('@/app/api/notifications/route');
    const res = await GET(noCookieReq('http://localhost/api/notifications'), emptyParams);
    expect(res.status).toBe(401);
  });

  it('GET /api/library → 401', async () => {
    const { GET } = await import('@/app/api/library/route');
    const res = await GET(noCookieReq('http://localhost/api/library'), emptyParams);
    expect(res.status).toBe(401);
  });

  it('GET /api/catalogs → 401', async () => {
    const { GET } = await import('@/app/api/catalogs/route');
    const res = await GET(noCookieReq('http://localhost/api/catalogs'), emptyParams);
    expect(res.status).toBe(401);
  });

  it('GET /api/admin/offices → 401', async () => {
    const { GET } = await import('@/app/api/admin/offices/route');
    const res = await GET(noCookieReq('http://localhost/api/admin/offices'), emptyParams);
    expect(res.status).toBe(401);
  });

  // TODO(form-redesign): /api/forms 401 smoke test removed in Phase 0 teardown; rebuilt in Phase 7.

  it('GET /api/browser-presets → 401', async () => {
    const { GET } = await import('@/app/api/browser-presets/route');
    const res = await GET(noCookieReq('http://localhost/api/browser-presets'), emptyParams);
    expect(res.status).toBe(401);
  });

  it('GET /api/admin/alerts → 401', async () => {
    const { GET } = await import('@/app/api/admin/alerts/route');
    const res = await GET(noCookieReq('http://localhost/api/admin/alerts'), emptyParams);
    expect(res.status).toBe(401);
  });
});
