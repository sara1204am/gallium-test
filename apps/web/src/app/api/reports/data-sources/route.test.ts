/**
 * Tests for GET /api/reports/data-sources
 *
 * Mocks:
 *  - @/server/http/with-auth (withAuth + requireAuth passthrough)
 *  - @/server/http/context (buildContext, extractIp)
 *  - @/server/reports/runner (listQueryKeysWithColumns)
 *
 * Covers:
 *  1. 200 with the data-source list.
 *  2. Each entry is mapped to { queryKey, label, columns }.
 *  3. 401 when unauthenticated.
 *  4. 500 on unexpected server errors.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// ─── Mocks ────────────────────────────────────────────────────────────────────

const mockLogger = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  child: vi.fn().mockReturnThis(),
};

const mockCtx = {
  requestId: 'test-request-id',
  ip: '127.0.0.1',
  prisma: {},
  prismaReplica: null,
  redis: {},
  qc: {},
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
  return { requireAuth, withAuth };
});

vi.mock('@/server/reports/runner', () => ({
  listQueryKeysWithColumns: vi.fn(() => [
    {
      key: 'beneficiary-list',
      label: 'Beneficiaries — roster',
      columns: [
        { key: 'id', label: 'reports.columns.id', dataType: 'string' },
        { key: 'firstName', label: 'reports.columns.firstName', dataType: 'string' },
      ],
    },
    {
      key: 'office-list',
      label: 'Offices — directory',
      columns: [{ key: 'name', label: 'reports.columns.name', dataType: 'string' }],
    },
  ]),
}));

import { GET } from './route';

// ─── Helpers ─────────────────────────────────────────────────────────────────

function makeRequest(): NextRequest {
  return new NextRequest('http://localhost/api/reports/data-sources', {
    method: 'GET',
  });
}

// ─── Tests ────────────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.clearAllMocks();
  mockCtx.user = undefined;
});

describe('GET /api/reports/data-sources', () => {
  it('returns 200 with the data-source list', async () => {
    const res = await GET(makeRequest(), { params: Promise.resolve({}) });
    expect(res.status).toBe(200);

    const data = (await res.json()) as unknown[];
    expect(Array.isArray(data)).toBe(true);
    expect(data).toHaveLength(2);
  });

  it('maps each entry to { queryKey, label, columns }', async () => {
    const res = await GET(makeRequest(), { params: Promise.resolve({}) });
    const data = (await res.json()) as Array<Record<string, unknown>>;

    for (const entry of data) {
      expect(entry.queryKey).toBeTruthy();
      expect(entry.label).toBeTruthy();
      expect(Array.isArray(entry.columns)).toBe(true);
    }
    expect(data[0]?.queryKey).toBe('beneficiary-list');
  });

  it('returns 401 when authentication fails', async () => {
    const { requireAuth } = await import('@/server/http/with-auth');
    const { UnauthorizedError } = await import('@/server/http/errors');
    vi.mocked(requireAuth).mockRejectedValueOnce(new UnauthorizedError());

    const res = await GET(makeRequest(), { params: Promise.resolve({}) });
    expect(res.status).toBe(401);
  });

  it('returns 500 on unexpected server errors', async () => {
    const { requireAuth } = await import('@/server/http/with-auth');
    vi.mocked(requireAuth).mockRejectedValueOnce(new Error('database connection failed'));

    const res = await GET(makeRequest(), { params: Promise.resolve({}) });
    expect(res.status).toBe(500);
  });
});
