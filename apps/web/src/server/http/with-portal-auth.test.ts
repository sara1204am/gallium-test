/**
 * Smoke tests for the `withPortalAuth` wrapper — the portal counterpart to
 * `withAuth`. Mirrors `with-auth.test.ts`: hoisted vi.mock of the auth
 * boundaries (portal-jwt, prisma, context, logger) and NextRequest
 * construction, so we exercise the wrapper's claim handling, audience guard
 * (via portal-jwt mock), CSRF enforcement and error mapping without a real DB
 * or Redis.
 *
 * Mock boundaries:
 *  - @/server/auth/portal-jwt → verifyPortalAccessToken (control success/fail)
 *  - @/server/prisma          → beneficiary / person_account freshness rows
 *  - @/server/http/context    → buildContext / extractIp (side-effect-free)
 *  - @/server/logger          → silence pino
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// ─── Infrastructure mocks (hoisted before any source import) ──────────────────

// Prisma — beneficiary (v2) + person_account (v1) freshness lookups.
vi.mock('@/server/prisma', () => ({
  prisma: {
    beneficiary: { findUnique: vi.fn() },
    person_account: { findUnique: vi.fn() },
  },
}));

vi.mock('@/server/prisma-replica', () => ({ prismaReplica: null }));

// Portal JWT — control verify success/failure per test.
const mockVerifyPortal = vi.fn();
vi.mock('@/server/auth/portal-jwt', () => ({
  verifyPortalAccessToken: (...args: unknown[]) => mockVerifyPortal(...args),
  PORTAL_AUD: 'portal',
  STAFF_AUD: 'staff',
}));

// Context — lightweight, no pino/AsyncLocalStorage side-effects.
const mockBuildContext = vi.fn();
vi.mock('@/server/http/context', () => ({
  buildContext: (...args: unknown[]) => mockBuildContext(...args),
  extractIp: vi.fn().mockReturnValue('127.0.0.1'),
}));

vi.mock('@/server/query-cache', () => ({
  QueryCache: vi.fn().mockImplementation(() => ({ get: vi.fn(), set: vi.fn(), invalidate: vi.fn() })),
}));

vi.mock('@/server/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() },
}));

vi.mock('@/server/prisma-audit', () => ({ auditContext: { enterWith: vi.fn() } }));
vi.mock('@/server/prisma-slow-query', () => ({ queryRequestContext: { enterWith: vi.fn() } }));

// ─── Source imports (after mocks) ─────────────────────────────────────────────

import { withPortalAuth } from './with-portal-auth';
import { ForbiddenError, UnauthorizedError } from './errors';
import { PORTAL_COOKIE_NAMES } from '../auth/portal-cookies';

// ─── Shared fixtures ──────────────────────────────────────────────────────────

const BASE_URL = 'http://localhost/api/portal/test';
const NOW = Math.floor(Date.now() / 1000);

/** v2 claims: sub === beneficiaryId (the beneficiary IS the subject). */
const v2Claims = {
  sub: 'benef-1',
  beneficiaryId: 'benef-1',
  email: 'b@example.com',
  role: 'portal' as const,
  aud: 'portal' as const,
  sessionVersion: 1,
  otpVerifiedAt: 0,
  familyId: 'fam-1',
  iat: NOW - 60,
};

/** v1 legacy claims: sub is a person_account.id distinct from beneficiaryId. */
const v1Claims = {
  ...v2Claims,
  sub: 'account-9',
  beneficiaryId: 'benef-1',
};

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

function tokenCookie(token = 'valid-token'): string {
  return `${PORTAL_COOKIE_NAMES.access}=${token}`;
}

const csrfToken = 'portal-csrf-token';
function csrfCookieAndHeader(): { cookies: string; headers: Record<string, string> } {
  return {
    cookies: `${PORTAL_COOKIE_NAMES.access}=valid-token; ${PORTAL_COOKIE_NAMES.csrf}=${csrfToken}`,
    headers: { 'x-csrf-token': csrfToken },
  };
}

const noopHandler = vi.fn().mockResolvedValue(
  new Response(JSON.stringify({ ok: true }), { status: 200 }),
);

const defaultRouteCtx = { params: Promise.resolve({}) };

/** Active beneficiary row returned by prisma.beneficiary.findUnique (v2 path). */
const activeBeneficiaryRow = {
  status: 'active',
  softDelete: false,
  sessionVersion: 1,
  passwordChangedAt: null,
  lockedUntil: null,
};

/** Active account row returned by prisma.person_account.findUnique (v1 path). */
const activeAccountRow = { status: 'active', softDelete: false, passwordChangedAt: null };

async function setBeneficiaryRow(row: unknown): Promise<void> {
  const { prisma } = await import('@/server/prisma');
  vi.mocked(prisma.beneficiary.findUnique).mockResolvedValue(row as never);
}
async function setAccountRow(row: unknown): Promise<void> {
  const { prisma } = await import('@/server/prisma');
  vi.mocked(prisma.person_account.findUnique).mockResolvedValue(row as never);
}

beforeEach(async () => {
  vi.clearAllMocks();
  stubCtx.user = undefined;
  mockBuildContext.mockReturnValue({ ...stubCtx });
  mockVerifyPortal.mockResolvedValue(v2Claims);
  await setBeneficiaryRow(activeBeneficiaryRow);
  await setAccountRow(activeAccountRow);
});

// ─── No token cookie → 401 ────────────────────────────────────────────────────

describe('withPortalAuth — no token cookie → 401', () => {
  it('returns 401 when the portal access cookie is absent', async () => {
    const handler = withPortalAuth(noopHandler);
    const res = await handler(makeRequest('GET', ''), defaultRouteCtx);
    expect(res.status).toBe(401);
    expect(noopHandler).not.toHaveBeenCalled();
  });
});

// ─── Invalid / audience-mismatch token → 401 ──────────────────────────────────

describe('withPortalAuth — invalid token → 401', () => {
  it('returns 401 when verification fails (bad signature)', async () => {
    mockVerifyPortal.mockRejectedValue(new UnauthorizedError('portal_token_invalid'));
    const handler = withPortalAuth(noopHandler);
    const res = await handler(makeRequest('GET', tokenCookie('garbage')), defaultRouteCtx);
    expect(res.status).toBe(401);
    expect(noopHandler).not.toHaveBeenCalled();
  });

  it('returns 401 when a staff token is presented (audience mismatch)', async () => {
    // portal-jwt maps a wrong-audience token to this code; the wrapper surfaces 401.
    mockVerifyPortal.mockRejectedValue(new UnauthorizedError('portal_token_audience_mismatch'));
    const handler = withPortalAuth(noopHandler);
    const res = await handler(makeRequest('GET', tokenCookie('staff-token')), defaultRouteCtx);
    expect(res.status).toBe(401);
  });

  it('returns 401 for an expired token', async () => {
    mockVerifyPortal.mockRejectedValue(new UnauthorizedError('portal_token_expired'));
    const handler = withPortalAuth(noopHandler);
    const res = await handler(makeRequest('GET', tokenCookie('expired')), defaultRouteCtx);
    expect(res.status).toBe(401);
  });
});

// ─── v2 freshness / account-state checks ──────────────────────────────────────

describe('withPortalAuth — v2 beneficiary state', () => {
  it('returns 401 when the beneficiary row is missing', async () => {
    await setBeneficiaryRow(null);
    const handler = withPortalAuth(noopHandler);
    const res = await handler(makeRequest('GET', tokenCookie()), defaultRouteCtx);
    expect(res.status).toBe(401);
  });

  it('returns 401 when the beneficiary is soft-deleted', async () => {
    await setBeneficiaryRow({ ...activeBeneficiaryRow, softDelete: true });
    const handler = withPortalAuth(noopHandler);
    const res = await handler(makeRequest('GET', tokenCookie()), defaultRouteCtx);
    expect(res.status).toBe(401);
  });

  it('returns 403 when the beneficiary is suspended (status != active)', async () => {
    await setBeneficiaryRow({ ...activeBeneficiaryRow, status: 'inactive' });
    const handler = withPortalAuth(noopHandler);
    const res = await handler(makeRequest('GET', tokenCookie()), defaultRouteCtx);
    expect(res.status).toBe(403);
  });

  it('returns 403 when the beneficiary is locked (lockedUntil in the future)', async () => {
    await setBeneficiaryRow({ ...activeBeneficiaryRow, lockedUntil: new Date(Date.now() + 60_000) });
    const handler = withPortalAuth(noopHandler);
    const res = await handler(makeRequest('GET', tokenCookie()), defaultRouteCtx);
    expect(res.status).toBe(403);
  });

  it('passes when lockedUntil is in the past (auto-unlock)', async () => {
    await setBeneficiaryRow({ ...activeBeneficiaryRow, lockedUntil: new Date(Date.now() - 60_000) });
    const { cookies } = csrfCookieAndHeader();
    const handler = withPortalAuth(noopHandler);
    const res = await handler(makeRequest('GET', cookies), defaultRouteCtx);
    expect(res.status).toBe(200);
  });

  it('returns 401 when the token sessionVersion is below the live value', async () => {
    mockVerifyPortal.mockResolvedValue({ ...v2Claims, sessionVersion: 0 });
    await setBeneficiaryRow({ ...activeBeneficiaryRow, sessionVersion: 2 });
    const handler = withPortalAuth(noopHandler);
    const res = await handler(makeRequest('GET', tokenCookie()), defaultRouteCtx);
    expect(res.status).toBe(401);
  });

  it('returns 401 when the token was issued before a password change', async () => {
    const oldIat = NOW - 7200;
    mockVerifyPortal.mockResolvedValue({ ...v2Claims, iat: oldIat });
    await setBeneficiaryRow({ ...activeBeneficiaryRow, passwordChangedAt: new Date(Date.now() - 3600_000) });
    const handler = withPortalAuth(noopHandler);
    const res = await handler(makeRequest('GET', tokenCookie()), defaultRouteCtx);
    expect(res.status).toBe(401);
  });
});

// ─── v1 legacy account path ───────────────────────────────────────────────────

describe('withPortalAuth — v1 legacy account state', () => {
  it('returns 401 when the person_account row is missing', async () => {
    mockVerifyPortal.mockResolvedValue(v1Claims);
    await setAccountRow(null);
    const handler = withPortalAuth(noopHandler);
    const res = await handler(makeRequest('GET', tokenCookie()), defaultRouteCtx);
    expect(res.status).toBe(401);
  });

  it('returns 403 when the legacy account is suspended', async () => {
    mockVerifyPortal.mockResolvedValue(v1Claims);
    await setAccountRow({ ...activeAccountRow, status: 'suspended' });
    const handler = withPortalAuth(noopHandler);
    const res = await handler(makeRequest('GET', tokenCookie()), defaultRouteCtx);
    expect(res.status).toBe(403);
  });

  it('returns 403 when otpRequired and the v1 session is not OTP-verified', async () => {
    mockVerifyPortal.mockResolvedValue({ ...v1Claims, otpVerifiedAt: 0 });
    const { cookies } = csrfCookieAndHeader();
    const handler = withPortalAuth(noopHandler, { otpRequired: true });
    const res = await handler(makeRequest('GET', cookies), defaultRouteCtx);
    expect(res.status).toBe(403);
  });

  it('passes otp gate for v2 tokens (otpRequired ignored)', async () => {
    mockVerifyPortal.mockResolvedValue(v2Claims); // v2: otp option ignored
    const { cookies } = csrfCookieAndHeader();
    const handler = withPortalAuth(noopHandler, { otpRequired: true });
    const res = await handler(makeRequest('GET', cookies), defaultRouteCtx);
    expect(res.status).toBe(200);
  });
});

// ─── CSRF enforcement on mutations ────────────────────────────────────────────

describe('withPortalAuth — CSRF enforcement', () => {
  it('returns 403 when CSRF header/cookie is missing on a POST', async () => {
    const handler = withPortalAuth(noopHandler);
    const res = await handler(makeRequest('POST', tokenCookie()), defaultRouteCtx);
    expect(res.status).toBe(403);
    expect(noopHandler).not.toHaveBeenCalled();
  });

  it('returns 403 when CSRF header does not match the cookie', async () => {
    const handler = withPortalAuth(noopHandler);
    const cookies = `${PORTAL_COOKIE_NAMES.access}=valid-token; ${PORTAL_COOKIE_NAMES.csrf}=aaa`;
    const res = await handler(makeRequest('POST', cookies, { 'x-csrf-token': 'bbb' }), defaultRouteCtx);
    expect(res.status).toBe(403);
  });

  it('passes a POST with a matching double-submit CSRF token', async () => {
    const { cookies, headers } = csrfCookieAndHeader();
    const handler = withPortalAuth(noopHandler);
    const res = await handler(makeRequest('POST', cookies, headers), defaultRouteCtx);
    expect(res.status).toBe(200);
    expect(noopHandler).toHaveBeenCalledOnce();
  });

  it('skips CSRF for GET even when csrf defaults to true', async () => {
    const handler = withPortalAuth(noopHandler);
    const res = await handler(makeRequest('GET', tokenCookie()), defaultRouteCtx);
    expect(res.status).toBe(200);
  });

  it('skips CSRF entirely when csrf: false', async () => {
    const handler = withPortalAuth(noopHandler, { csrf: false });
    const res = await handler(makeRequest('POST', tokenCookie()), defaultRouteCtx);
    expect(res.status).toBe(200);
    expect(noopHandler).toHaveBeenCalledOnce();
  });
});

// ─── Happy path + ctx wiring + error mapping ──────────────────────────────────

describe('withPortalAuth — happy path', () => {
  it('calls the wrapped handler and returns its response (GET)', async () => {
    const handler = withPortalAuth(noopHandler);
    const res = await handler(makeRequest('GET', tokenCookie()), defaultRouteCtx);
    expect(res.status).toBe(200);
    expect(noopHandler).toHaveBeenCalledOnce();
  });

  it('pins ctx.user to the beneficiary with role=portal and no officeIds', async () => {
    let captured: unknown;
    const capturing = vi.fn().mockImplementation(({ ctx }: { ctx: typeof stubCtx }) => {
      captured = ctx;
      return new Response('{}', { status: 200 });
    });
    const handler = withPortalAuth(capturing);
    await handler(makeRequest('GET', tokenCookie()), defaultRouteCtx);
    const ctx = captured as { user?: { id: string; email: string; roles: string[]; officeIds: string[] } };
    expect(ctx.user).toEqual({
      id: v2Claims.sub,
      email: v2Claims.email,
      roles: ['portal'],
      officeIds: [],
    });
  });

  it('passes claims and resolved params to the handler', async () => {
    const capture = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    const handler = withPortalAuth<{ id: string }>(capture);
    await handler(makeRequest('GET', tokenCookie()), { params: Promise.resolve({ id: 'doc-42' }) });
    expect(capture).toHaveBeenCalledWith(
      expect.objectContaining({ params: { id: 'doc-42' }, claims: expect.objectContaining({ beneficiaryId: 'benef-1' }) }),
    );
  });

  it('maps an unexpected (non-HttpError) throw to 500', async () => {
    mockVerifyPortal.mockRejectedValue(new Error('boom — not an HttpError'));
    const handler = withPortalAuth(noopHandler);
    const res = await handler(makeRequest('GET', tokenCookie()), defaultRouteCtx);
    expect(res.status).toBe(500);
    expect(noopHandler).not.toHaveBeenCalled();
  });

  it('maps a ForbiddenError thrown inside the handler to 403', async () => {
    const throwing = vi.fn().mockRejectedValue(new ForbiddenError('handler_denied'));
    const handler = withPortalAuth(throwing);
    const { cookies, headers } = csrfCookieAndHeader();
    const res = await handler(makeRequest('POST', cookies, headers), defaultRouteCtx);
    expect(res.status).toBe(403);
  });
});
