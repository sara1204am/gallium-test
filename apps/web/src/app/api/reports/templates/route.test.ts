/**
 * Tests for GET /api/reports/templates
 *
 * Mocks:
 *  - @/server/http/with-auth (withAuth + requireAuth passthrough)
 *  - @/server/http/context (buildContext, extractIp)
 *  - @/server/reports/report-templates (REPORT_TEMPLATES)
 *
 * Covers:
 *  1. Returns the template list with status 200.
 *  2. Each template entry includes id, name, description, queryKey, canvas.
 *  3. Unauthenticated request returns 401.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { reportCanvasSchema } from '@ga10/shared';

// ─── Hoisted mocks (factories that reference constants) ───────────────────────

const { mockCanvas } = vi.hoisted(() => {
  return {
    mockCanvas: {
      schemaVersion: 1 as const,
      page: {
        size: 'A4' as const,
        orientation: 'portrait' as const,
        margins: { top: 40, right: 40, bottom: 40, left: 40 },
      },
      dataSources: [{ id: 'main', queryKey: 'beneficiary-list', params: {} }],
      variables: [] as never[],
      bands: [
        { kind: 'title' as const, height: 80, elements: [] as never[] },
        { kind: 'pageHeader' as const, height: 30, elements: [] as never[] },
        { kind: 'detail' as const, height: 28, repeatsOver: 'main', elements: [] as never[] },
        { kind: 'summary' as const, height: 60, elements: [] as never[] },
        { kind: 'pageFooter' as const, height: 30, elements: [] as never[] },
      ],
    },
  };
});

vi.mock('@/server/reports/report-templates', () => ({
  REPORT_TEMPLATES: [
    {
      id: 'beneficiary-roster',
      name: 'reports.template.beneficiaryRoster.name',
      description: 'reports.template.beneficiaryRoster.description',
      queryKey: 'beneficiary-list',
      canvas: mockCanvas,
    },
    {
      id: 'office-directory',
      name: 'reports.template.officeDirectory.name',
      description: 'reports.template.officeDirectory.description',
      queryKey: 'office-list',
      canvas: mockCanvas,
    },
  ],
}));

// ─── Other mocks ──────────────────────────────────────────────────────────────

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
    sub: 'user-1', email: 'test@example.com', roles: ['editor'], officeIds: ['office-1'],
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

import { GET } from './route';

// ─── Helpers ─────────────────────────────────────────────────────────────────

function makeRequest(): NextRequest {
  return new NextRequest('http://localhost/api/reports/templates', {
    method: 'GET',
  });
}

// ─── Tests ────────────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.clearAllMocks();
  mockCtx.user = undefined;
});

describe('GET /api/reports/templates', () => {
  it('returns 200 with the template list', async () => {
    const res = await GET(makeRequest(), { params: Promise.resolve({}) });
    expect(res.status).toBe(200);

    const data = await res.json() as unknown[];
    expect(Array.isArray(data)).toBe(true);
    expect(data).toHaveLength(2);
  });

  it('each template entry includes id, name, description, queryKey, canvas', async () => {
    const res = await GET(makeRequest(), { params: Promise.resolve({}) });
    const data = await res.json() as Array<Record<string, unknown>>;

    for (const entry of data) {
      expect(entry.id).toBeTruthy();
      expect(entry.name).toBeTruthy();
      expect(entry.description).toBeTruthy();
      expect(entry.queryKey).toBeTruthy();
      expect(entry.canvas).toBeDefined();
    }
  });

  it('canvases in the response are schema-valid', async () => {
    const res = await GET(makeRequest(), { params: Promise.resolve({}) });
    const data = await res.json() as Array<{ canvas: unknown }>;

    for (const entry of data) {
      const result = reportCanvasSchema.safeParse(entry.canvas);
      expect(result.success).toBe(true);
    }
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
