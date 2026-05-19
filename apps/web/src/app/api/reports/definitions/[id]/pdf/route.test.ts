/**
 * Tests for POST /api/reports/definitions/[id]/pdf
 *
 * Mocks:
 *  - @/server/http/with-auth (withAuth + requireAuth passthrough)
 *  - @/server/http/context (buildContext, extractIp)
 *  - @/server/auth/csrf (verifyCsrf)
 *  - @/server/http/rate-limit (consumeRateLimit)
 *  - @/server/repositories/report-definition.repository (findDefinitionById)
 *  - @/server/queues/report-render-definition.queue (reportRenderDefinitionQueue)
 *
 * Covers:
 *  1. 202 with jobId + executionId when the definition exists and canvas is valid.
 *  2. 404 when the definition is not found.
 *  3. 400 when the stored canvas is schema-invalid.
 *  4. 401 when unauthenticated.
 *  5. 429 when rate limit is exceeded.
 *  6. 400 when body has unexpected fields (strict schema).
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { REPORT_CANVAS_SCHEMA_VERSION } from '@ga10/shared';

// ─── Mocks ────────────────────────────────────────────────────────────────────

const mockLogger = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  child: vi.fn().mockReturnThis(),
};

const mockExecution = { id: 'exec-1', pdfStatus: 'QUEUED' };
const mockPrisma = {
  report_execution: {
    create: vi.fn().mockResolvedValue(mockExecution),
  },
};

const mockCtx = {
  requestId: 'test-request-id',
  ip: '127.0.0.1',
  prisma: mockPrisma,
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

vi.mock('@/server/auth/csrf', () => ({
  verifyCsrf: vi.fn(),
}));

vi.mock('@/server/http/rate-limit', () => ({
  consumeRateLimit: vi.fn().mockResolvedValue(undefined),
}));

const mockFindDefinitionById = vi.fn();

vi.mock('@/server/repositories/report-definition.repository', () => ({
  findDefinitionById: (...args: unknown[]) => mockFindDefinitionById(...args),
}));

const mockQueueAdd = vi.fn().mockResolvedValue({ id: 'job-1' });

vi.mock('@/server/queues/report-render-definition.queue', () => ({
  reportRenderDefinitionQueue: {
    add: (...args: unknown[]) => mockQueueAdd(...args),
  },
}));

// ─── Import route AFTER mocks ─────────────────────────────────────────────────

import { POST } from './route';

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const validCanvas = {
  schemaVersion: REPORT_CANVAS_SCHEMA_VERSION,
  page: { size: 'A4', orientation: 'portrait', margins: { top: 40, right: 40, bottom: 40, left: 40 } },
  dataSources: [{ id: 'main', queryKey: 'beneficiary-list', params: {} }],
  variables: [],
  bands: [
    { kind: 'title', height: 80, elements: [] },
    { kind: 'pageHeader', height: 30, elements: [] },
    { kind: 'detail', height: 28, repeatsOver: 'main', elements: [] },
    { kind: 'summary', height: 60, elements: [] },
    { kind: 'pageFooter', height: 30, elements: [] },
  ],
};

const validRow = {
  id: 'def-1',
  name: 'Test Report',
  canvas: validCanvas,
  status: 'published',
};

function makeRequest(
  id = 'def-1',
  body: Record<string, unknown> = {},
): [NextRequest, { params: Promise<{ id: string }> }] {
  const req = new NextRequest(
    `http://localhost/api/reports/definitions/${id}/pdf`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    },
  );
  return [req, { params: Promise.resolve({ id }) }];
}

// ─── Tests ────────────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.clearAllMocks();
  mockCtx.user = undefined;
  mockFindDefinitionById.mockResolvedValue(validRow);
  mockPrisma.report_execution.create.mockResolvedValue(mockExecution);
  mockQueueAdd.mockResolvedValue({ id: 'job-1' });
});

describe('POST /api/reports/definitions/[id]/pdf', () => {
  it('returns 202 with jobId and executionId on success', async () => {
    const [req, ctx] = makeRequest();
    const res = await POST(req, ctx);

    expect(res.status).toBe(202);
    const data = await res.json() as { jobId: string; executionId: string };
    expect(data.jobId).toBe('job-1');
    expect(data.executionId).toBe('exec-1');
  });

  it('queues the job with the definition canvas', async () => {
    const [req, ctx] = makeRequest();
    await POST(req, ctx);

    expect(mockQueueAdd).toHaveBeenCalledWith(
      'render-definition-pdf',
      expect.objectContaining({
        definitionId: 'def-1',
        canvas: expect.objectContaining({ schemaVersion: REPORT_CANVAS_SCHEMA_VERSION }),
      }),
    );
  });

  it('returns 404 when definition is not found', async () => {
    mockFindDefinitionById.mockResolvedValue(null);

    const [req, ctx] = makeRequest('nonexistent-id');
    const res = await POST(req, ctx);

    expect(res.status).toBe(404);
  });

  it('returns 400 when stored canvas is schema-invalid', async () => {
    mockFindDefinitionById.mockResolvedValue({
      ...validRow,
      canvas: { malformed: true, schemaVersion: 99 },
    });

    const [req, ctx] = makeRequest();
    const res = await POST(req, ctx);

    expect(res.status).toBe(400);
  });

  it('returns 400 when request body has unexpected fields', async () => {
    const [req, ctx] = makeRequest('def-1', {
      dataSourceParams: {},
      unexpectedField: 'should-fail',
    });
    const res = await POST(req, ctx);

    expect(res.status).toBe(400);
  });

  it('returns 401 when unauthenticated', async () => {
    const { requireAuth } = await import('@/server/http/with-auth');
    const { UnauthorizedError } = await import('@/server/http/errors');
    vi.mocked(requireAuth).mockRejectedValueOnce(new UnauthorizedError());

    const [req, ctx] = makeRequest();
    const res = await POST(req, ctx);

    expect(res.status).toBe(401);
  });

  it('returns 429 when rate limit is exceeded', async () => {
    const { consumeRateLimit } = await import('@/server/http/rate-limit');
    const { RateLimitError } = await import('@/server/http/errors');
    vi.mocked(consumeRateLimit).mockRejectedValueOnce(new RateLimitError(60));

    const [req, ctx] = makeRequest();
    const res = await POST(req, ctx);

    expect(res.status).toBe(429);
  });
});
