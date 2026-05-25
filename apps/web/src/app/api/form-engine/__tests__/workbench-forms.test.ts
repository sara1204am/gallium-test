/**
 * Tests for workbench-forms route handlers. The repository barrel is mocked
 * at the boundary so these tests focus on:
 *  - Auth enforcement (401/403 paths)
 *  - Zod body validation (400 paths)
 *  - The undo-status GET + undo POST (wired to the undo-log repository)
 *  - The approve POST auth gate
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

// The workbench-forms routes call the FE-1 repository barrel. Mock it at the
// boundary so the handler logic (auth, validation, status mapping) is what is
// under test, not the Prisma data layer.
vi.mock('@/server/repositories/form-engine', () => ({
  resolveSingletonProjectId: vi.fn(async () => 'proj-1'),
  // Resolve any id/uid to the canonical id so undo/redo/etc. proceed.
  resolveWorkbenchFormId: vi.fn(async (_tx: unknown, _projectId: string, idOrUid: string) => idOrUid),
  findWorkbenchFormsByProject: vi.fn(async () => []),
  createWorkbenchForm: vi.fn(async () => ({ id: 'wf-001', uid: 'aaaaaaaa' })),
  bulkDeleteWorkbenchForms: vi.fn(async () => 0),
  getUndoStatus: vi.fn(async () => ({
    canUndo: false,
    canRedo: false,
    lastDescription: '',
    nextUndoDescription: '',
    nextRedoDescription: '',
  })),
  applyUndo: vi.fn(async () => null),
  applyRedo: vi.fn(async () => null),
  listVersions: vi.fn(async () => []),
}));

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => ({
    requestId: 'req-001',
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
  sub: 'user-abc',
  email: 'admin@example.com',
  roles: ['admin'],
  officeIds: [],
  iat: Math.floor(Date.now() / 1000),
};

// ─── Tests — GET /workbench-forms (unauthenticated) ───────────────────────────

describe('GET /api/form-engine/workbench-forms', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when no JWT is present', async () => {
    // Must be a real HttpError subclass so requireFeAuth's catch maps it correctly.
    const { UnauthorizedError } = await import('@/server/http/errors');
    vi.mocked(requireAuth).mockRejectedValue(new UnauthorizedError('token_missing'));

    const { GET } = await import('../workbench-forms/route');
    const req = new NextRequest('http://localhost/api/form-engine/workbench-forms');
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('returns 403 when Casbin denies', async () => {
    vi.mocked(requireAuth).mockResolvedValue(mockClaims as never);
    vi.mocked(enforce).mockResolvedValue(false);

    const { GET } = await import('../workbench-forms/route');
    const req = new NextRequest('http://localhost/api/form-engine/workbench-forms');
    const res = await GET(req);
    expect(res.status).toBe(403);
  });
});

// ─── Tests — POST /workbench-forms validation ─────────────────────────────────

describe('POST /api/form-engine/workbench-forms (validation)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAuth).mockResolvedValue(mockClaims as never);
    vi.mocked(enforce).mockResolvedValue(true);
  });

  it('returns 400 when body is invalid JSON', async () => {
    const { POST } = await import('../workbench-forms/route');
    const req = new NextRequest('http://localhost/api/form-engine/workbench-forms', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: 'not-json!!!',
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('returns 400 when required fields violate schema', async () => {
    const { POST } = await import('../workbench-forms/route');
    const req = new NextRequest('http://localhost/api/form-engine/workbench-forms', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'invalid_status_value' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });
});

// ─── Tests — GET /workbench-forms/[formId]/undo-status ───────────────────────

describe('GET /api/form-engine/workbench-forms/[formId]/undo-status', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAuth).mockResolvedValue(mockClaims as never);
    vi.mocked(enforce).mockResolvedValue(true);
  });

  it('returns the undo-log status from the repository', async () => {
    const { GET } = await import('../workbench-forms/[formId]/undo-status/route');
    const req = new NextRequest('http://localhost/api/form-engine/workbench-forms/wf-001/undo-status');
    const res = await GET(req, { params: Promise.resolve({ formId: 'wf-001' }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.canUndo).toBe(false);
    expect(body.canRedo).toBe(false);
  });
});

// ─── Tests — POST /workbench-forms/[formId]/undo ─────────────────────────────
// The route is LIVE — wired to `applyUndo`. With nothing to undo it responds
// 200 `{ ok: true, undone: false, entry: null }`.

describe('POST /api/form-engine/workbench-forms/[formId]/undo', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAuth).mockResolvedValue(mockClaims as never);
    vi.mocked(enforce).mockResolvedValue(true);
  });

  it('returns 200 with undone=false when there is nothing to undo', async () => {
    const { POST } = await import('../workbench-forms/[formId]/undo/route');
    const req = new NextRequest('http://localhost/api/form-engine/workbench-forms/wf-001/undo', {
      method: 'POST',
    });
    const res = await POST(req, { params: Promise.resolve({ formId: 'wf-001' }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.undone).toBe(false);
  });
});

// ─── Tests — GET /workbench-forms/[formId]/versions (auth) ───────────────────

describe('GET /api/form-engine/workbench-forms/[formId]/versions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 403 when Casbin denies', async () => {
    vi.mocked(requireAuth).mockResolvedValue(mockClaims as never);
    vi.mocked(enforce).mockResolvedValue(false);

    const { GET } = await import('../workbench-forms/[formId]/versions/route');
    const req = new NextRequest('http://localhost/api/form-engine/workbench-forms/wf-001/versions');
    const res = await GET(req, { params: Promise.resolve({ formId: 'wf-001' }) });
    expect(res.status).toBe(403);
  });
});
