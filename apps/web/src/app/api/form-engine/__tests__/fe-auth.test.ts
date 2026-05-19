/**
 * Tests for the FE-2 shared auth helper (fe-auth.ts).
 * Verifies Casbin enforcement + JWT check integration without HTTP framework.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

// ─── Module mocks ─────────────────────────────────────────────────────────────

vi.mock('@/server/http/with-auth', () => ({
  requireAuth: vi.fn(),
}));

vi.mock('@/server/auth/acl', () => ({
  enforce: vi.fn(),
}));

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => ({
    requestId: 'test-id',
    ip: '127.0.0.1',
    prisma: {},
    redis: {},
    logger: { error: vi.fn(), info: vi.fn() },
  })),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

vi.mock('@/server/auth/csrf', () => ({
  verifyCsrf: vi.fn(),
}));

import { requireAuth } from '@/server/http/with-auth';
import { enforce } from '@/server/auth/acl';
import { requireFeAuth, isAuthError } from '../_helpers/fe-auth';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeReq(method = 'GET', url = 'http://localhost/api/form-engine/test'): NextRequest {
  return new NextRequest(url, { method });
}

const mockClaims = {
  sub: 'user-123',
  email: 'author@example.com',
  roles: ['admin'],
  officeIds: ['office-1'],
  iat: Math.floor(Date.now() / 1000),
};

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('requireFeAuth', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns auth result when JWT is valid and Casbin allows', async () => {
    vi.mocked(requireAuth).mockResolvedValue(mockClaims as never);
    vi.mocked(enforce).mockResolvedValue(true);

    const result = await requireFeAuth(makeReq(), 'read');
    expect(isAuthError(result)).toBe(false);
    if (!isAuthError(result)) {
      expect(result.claims.sub).toBe('user-123');
    }
  });

  it('returns 401 NextResponse when JWT is missing', async () => {
    const { UnauthorizedError } = await import('@/server/http/errors');
    vi.mocked(requireAuth).mockRejectedValue(new UnauthorizedError('token_missing'));

    const result = await requireFeAuth(makeReq(), 'read');
    expect(isAuthError(result)).toBe(true);
  });

  it('returns 403 NextResponse when Casbin denies', async () => {
    vi.mocked(requireAuth).mockResolvedValue(mockClaims as never);
    vi.mocked(enforce).mockResolvedValue(false);

    const result = await requireFeAuth(makeReq(), 'publish');
    expect(isAuthError(result)).toBe(true);
    if (result instanceof NextResponse) {
      expect(result.status).toBe(403);
    }
  });

  it('enforces "read" action for read-only operations', async () => {
    vi.mocked(requireAuth).mockResolvedValue(mockClaims as never);
    vi.mocked(enforce).mockResolvedValue(true);

    await requireFeAuth(makeReq('GET'), 'read');
    expect(enforce).toHaveBeenCalledWith(['admin'], 'form-engine', 'read');
  });

  it('enforces "publish" action for publish operations', async () => {
    vi.mocked(requireAuth).mockResolvedValue(mockClaims as never);
    vi.mocked(enforce).mockResolvedValue(true);

    await requireFeAuth(makeReq('POST'), 'publish');
    expect(enforce).toHaveBeenCalledWith(['admin'], 'form-engine', 'publish');
  });

  it('enforces "author" action for mutations', async () => {
    vi.mocked(requireAuth).mockResolvedValue(mockClaims as never);
    vi.mocked(enforce).mockResolvedValue(true);

    await requireFeAuth(makeReq('POST'), 'author');
    expect(enforce).toHaveBeenCalledWith(['admin'], 'form-engine', 'author');
  });
});
