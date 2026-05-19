/**
 * Tests for catalog route handlers. Focus on auth enforcement and validation.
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

// The catalog routes call the repo barrel. Mock it so "no project" is a clean
// null (→ 404) and the dedup/promote no-ops return their honest result.
vi.mock('@/server/repositories/form-engine', () => ({
  resolveSingletonProjectId: vi.fn(async () => null),
  findCatalogsByProject: vi.fn(async () => []),
  createCatalog: vi.fn(async () => ({ id: 'cat-1' })),
  dedupCatalogsByValue: vi.fn(async () => ({ merged: 0, removed: 0 })),
  promoteInlineLists: vi.fn(async () => ({ promoted: 0 })),
}));

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => ({
    requestId: 'req-cat',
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
import { resolveSingletonProjectId } from '@/server/repositories/form-engine';

const mockClaims = {
  sub: 'user-cat',
  email: 'admin@example.com',
  roles: ['admin'],
  officeIds: [],
  iat: Math.floor(Date.now() / 1000),
};

// ─── Tests — GET /catalogs ────────────────────────────────────────────────────

describe('GET /api/form-engine/catalogs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAuth).mockResolvedValue(mockClaims as never);
    vi.mocked(enforce).mockResolvedValue(true);
  });

  it('returns 404 when no Form Engine project exists', async () => {
    const { GET } = await import('../catalogs/route');
    const req = new NextRequest('http://localhost/api/form-engine/catalogs');
    const res = await GET(req);
    // resolveSingletonProjectId mocked → null → 404.
    expect(res.status).toBe(404);
  });

  it('enforces read action', async () => {
    const { GET } = await import('../catalogs/route');
    const req = new NextRequest('http://localhost/api/form-engine/catalogs');
    await GET(req);
    expect(enforce).toHaveBeenCalledWith(['admin'], 'form-engine', 'read');
  });
});

// ─── Tests — POST /catalogs validation ───────────────────────────────────────

describe('POST /api/form-engine/catalogs (validation)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAuth).mockResolvedValue(mockClaims as never);
    vi.mocked(enforce).mockResolvedValue(true);
  });

  it('returns 400 when name is missing', async () => {
    const { POST } = await import('../catalogs/route');
    const req = new NextRequest('http://localhost/api/form-engine/catalogs', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ description: 'no name field' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('returns 400 for invalid JSON body', async () => {
    const { POST } = await import('../catalogs/route');
    const req = new NextRequest('http://localhost/api/form-engine/catalogs', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{broken json',
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('enforces author action for POST', async () => {
    const { POST } = await import('../catalogs/route');
    const req = new NextRequest('http://localhost/api/form-engine/catalogs', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Test Catalog' }),
    });
    await POST(req);
    expect(enforce).toHaveBeenCalledWith(['admin'], 'form-engine', 'author');
  });
});

// ─── Tests — POST /catalogs/dedup-exact ──────────────────────────────────────
// The route is LIVE and runs a verified no-op (PLAN §2.2 P2 housekeeping):
// it responds 200 with `{ ok, notImplemented: true, merged: 0, removed: 0 }`.

describe('POST /api/form-engine/catalogs/dedup-exact', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAuth).mockResolvedValue(mockClaims as never);
    vi.mocked(enforce).mockResolvedValue(true);
    vi.mocked(resolveSingletonProjectId).mockResolvedValue('proj-1');
  });

  it('returns 200 with an honest no-op result', async () => {
    const { POST } = await import('../catalogs/dedup-exact/route');
    const req = new NextRequest('http://localhost/api/form-engine/catalogs/dedup-exact', {
      method: 'POST',
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.notImplemented).toBe(true);
    expect(body.merged).toBe(0);
  });
});

// ─── Tests — POST /catalogs/promote-inline-lists ─────────────────────────────

describe('POST /api/form-engine/catalogs/promote-inline-lists', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAuth).mockResolvedValue(mockClaims as never);
    vi.mocked(enforce).mockResolvedValue(true);
    vi.mocked(resolveSingletonProjectId).mockResolvedValue('proj-1');
  });

  it('returns 200 with an honest no-op result', async () => {
    const { POST } = await import('../catalogs/promote-inline-lists/route');
    const req = new NextRequest('http://localhost/api/form-engine/catalogs/promote-inline-lists', {
      method: 'POST',
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.promoted).toBe(0);
  });
});
