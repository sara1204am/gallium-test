// AUTH-008 — security test: CSRF behaviour of the sync push route.
//
// Sync v2 deliberately SKIPS the CSRF double-submit header on /api/sync/* and
// relies solely on SameSite=Lax auth cookies (REQ-AUTH-4). This test pins that
// contract from both directions:
//   1. A cross-origin POST WITHOUT cookies is rejected at the auth boundary
//      (401) — no JWT, no access. (SameSite=Lax means the browser would never
//      have attached the cookie anyway; the server-side 401 is the backstop.)
//   2. A same-origin POST WITH a valid auth cookie but NO X-CSRF-Token header
//      is NOT rejected for CSRF (no 403). It reaches the handler and returns a
//      domain status (200 success / 400 schema), proving csrf:false is in
//      effect.
//
// NOTE: the spec sketch referenced `/api/sync/push/v2`; the real route in this
// codebase is `/api/sync/push` (no v2 path segment). We test the real route.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { UnauthorizedError } from '@/server/http/errors';

// ─── Infrastructure mocks (hoisted before the route import) ───────────────────

vi.mock('@/server/redis', () => ({
  redis: { exists: vi.fn().mockResolvedValue(0), get: vi.fn(), set: vi.fn() },
}));

vi.mock('@/server/prisma', () => ({
  prisma: { user: { findUnique: vi.fn().mockResolvedValue({ passwordChangedAt: null }) } },
}));

vi.mock('@/server/prisma-replica', () => ({ prismaReplica: null }));

const mockVerifyAccessToken = vi.fn();
vi.mock('@/server/auth/jwt', () => ({
  verifyAccessToken: (...a: unknown[]) => mockVerifyAccessToken(...a),
}));

const mockIsJtiRevoked = vi.fn().mockResolvedValue(false);
vi.mock('@/server/auth/revocation', () => ({
  isJtiRevoked: (...a: unknown[]) => mockIsJtiRevoked(...a),
  revokeJti: vi.fn().mockResolvedValue(undefined),
}));

// verifyCsrf must NOT be reached for the sync push route. If it ever is, make
// it throw so the test fails loudly (a 403 would surface).
const mockVerifyCsrf = vi.fn((..._a: unknown[]) => {
  throw new Error('verifyCsrf must not be called for /api/sync/push (csrf:false)');
});
vi.mock('@/server/auth/csrf', () => ({
  verifyCsrf: (...a: unknown[]) => mockVerifyCsrf(...a),
}));

vi.mock('@/server/query-cache', () => ({
  QueryCache: vi.fn().mockImplementation(() => ({ get: vi.fn(), set: vi.fn(), invalidate: vi.fn() })),
}));

vi.mock('@/server/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() },
}));

vi.mock('@/server/prisma-audit', () => ({ auditContext: { enterWith: vi.fn() } }));
vi.mock('@/server/prisma-slow-query', () => ({ queryRequestContext: { enterWith: vi.fn() } }));

// Sync service — the handler calls applyOp per op. Return a benign outcome.
const mockApplyOp = vi.fn().mockResolvedValue({ opId: 'op-1', result: 'applied', entityId: 'e1' });
vi.mock('@/server/services/sync.service', () => ({
  applyOp: (...a: unknown[]) => mockApplyOp(...a),
}));

// ─── Source import (after mocks) ──────────────────────────────────────────────

import { POST } from '@/app/api/sync/push/route';

const URL = 'http://localhost/api/sync/push';
const routeCtx = { params: Promise.resolve({}) };

const validClaims = {
  sub: 'user-1',
  email: 'u@example.com',
  roles: ['editor'],
  officeIds: ['o1'],
  iat: Math.floor(Date.now() / 1000) - 60,
  jti: 'jti-1',
  exp: Math.floor(Date.now() / 1000) + 3600,
};

beforeEach(() => {
  vi.clearAllMocks();
  mockIsJtiRevoked.mockResolvedValue(false);
});

describe('sync v2 CSRF behaviour — /api/sync/push', () => {
  it('rejects a cross-origin POST without cookies with 401 (no JWT → no auth)', async () => {
    mockVerifyAccessToken.mockRejectedValue(new UnauthorizedError('token_missing'));

    const req = new NextRequest(URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
      body: JSON.stringify({ ops: [], deviceMeta: {} }),
    });

    const res = await POST(req, routeCtx);
    expect(res.status).toBe(401);
    expect(mockVerifyCsrf).not.toHaveBeenCalled();
  });

  it('accepts a same-origin POST with a valid cookie and NO CSRF header (csrf skipped)', async () => {
    mockVerifyAccessToken.mockResolvedValue(validClaims);

    const req = new NextRequest(URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: 'ga10_token=valid-token', // valid auth cookie, no ga10_csrf / X-CSRF-Token
      },
      body: JSON.stringify({ ops: [], deviceMeta: { deviceId: 'd1' } }),
    });

    const res = await POST(req, routeCtx);

    // The CSRF guard must NOT have run, and the request must NOT be a 403.
    expect(mockVerifyCsrf).not.toHaveBeenCalled();
    expect(res.status).not.toBe(403);
    // It reaches the handler: 200 (empty ops applied) or 400 (schema), per AC.
    expect([200, 400]).toContain(res.status);
  });
});
