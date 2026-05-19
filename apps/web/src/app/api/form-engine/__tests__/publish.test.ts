/**
 * Tests for POST /api/form-engine/publish and GET /api/form-engine/package.
 * Verifies auth + validation gates. The repository barrel is mocked so the
 * "no project" path resolves to a clean 404 (not a 500 from an empty prisma).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

// ─── Module mocks ─────────────────────────────────────────────────────────────

vi.mock('@/server/http/with-auth', () => ({
  requireAuth: vi.fn(),
}));

vi.mock('@/server/auth/acl', () => ({
  enforce: vi.fn(),
}));

// The publish/package routes resolve the singleton project via the repo
// barrel; mock it so "no project" is a clean null (→ 404) under test.
vi.mock('@/server/repositories/form-engine', () => ({
  resolveSingletonProjectId: vi.fn(async () => null),
}));

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => ({
    requestId: 'req-pub',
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

const mockClaims = {
  sub: 'user-pub',
  email: 'admin@example.com',
  roles: ['admin'],
  officeIds: [],
  iat: Math.floor(Date.now() / 1000),
};

// ─── Tests — GET /package ─────────────────────────────────────────────────────

describe('GET /api/form-engine/package', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAuth).mockResolvedValue(mockClaims as never);
    vi.mocked(enforce).mockResolvedValue(true);
  });

  it('enforces "read" action', async () => {
    const { GET } = await import('../package/route');
    const req = new NextRequest('http://localhost/api/form-engine/package');
    await GET(req);
    expect(enforce).toHaveBeenCalledWith(['admin'], 'form-engine', 'read');
  });

  it('returns 403 when Casbin denies', async () => {
    vi.mocked(enforce).mockResolvedValue(false);
    const { GET } = await import('../package/route');
    const req = new NextRequest('http://localhost/api/form-engine/package');
    const res = await GET(req);
    expect(res.status).toBe(403);
  });
});

// ─── Tests — POST /publish ────────────────────────────────────────────────────

describe('POST /api/form-engine/publish', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAuth).mockResolvedValue(mockClaims as never);
    vi.mocked(enforce).mockResolvedValue(true);
  });

  it('enforces "publish" action', async () => {
    const { POST } = await import('../publish/route');
    const req = new NextRequest('http://localhost/api/form-engine/publish', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    await POST(req);
    expect(enforce).toHaveBeenCalledWith(['admin'], 'form-engine', 'publish');
  });

  it('returns 403 when Casbin denies "publish" action', async () => {
    vi.mocked(enforce).mockResolvedValue(false);
    const { POST } = await import('../publish/route');
    const req = new NextRequest('http://localhost/api/form-engine/publish', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
  });

  it('returns 400 when mode is invalid', async () => {
    const { POST } = await import('../publish/route');
    const req = new NextRequest('http://localhost/api/form-engine/publish', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ mode: 'invalid-mode' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('accepts a valid body and returns 404 when no Form Engine project exists', async () => {
    const { POST } = await import('../publish/route');
    const req = new NextRequest('http://localhost/api/form-engine/publish', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ mode: 'apply', overwriteEditableCatalogs: false }),
    });
    const res = await POST(req);
    // resolveSingletonProjectId mocked → null → 404 (body validated, no 500).
    expect(res.status).toBe(404);
  });
});
