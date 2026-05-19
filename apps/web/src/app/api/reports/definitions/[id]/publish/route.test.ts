/**
 * Tests for POST /api/reports/definitions/[id]/publish
 *
 * Mocks:
 *  - @/server/http/with-auth (withAuth + requireAuth passthrough)
 *  - @/server/http/context (buildContext, extractIp)
 *  - @/server/auth/csrf (verifyCsrf)
 *  - @/server/services/report-definition.service (publishDefinitionService)
 *
 * Covers:
 *  1. 200 with the published definition when successful.
 *  2. 401 when unauthenticated.
 *  3. 404 when definition is not found.
 *  4. 500 on unexpected errors.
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

const mockPublishDefinitionService = vi.fn();

vi.mock('@/server/services/report-definition.service', () => ({
  publishDefinitionService: (...args: unknown[]) => mockPublishDefinitionService(...args),
  // Other service functions — not called by this route
  getDefinitionService: vi.fn(),
  updateDefinitionService: vi.fn(),
  deleteDefinitionService: vi.fn(),
  createDefinitionService: vi.fn(),
  listDefinitionsService: vi.fn(),
}));

// ─── Import route AFTER mocks ─────────────────────────────────────────────────

import { POST } from './route';

// ─── Helpers ─────────────────────────────────────────────────────────────────

const publishedDefinition = {
  id: 'def-1',
  name: 'My Report',
  status: 'published',
  version: 2,
};

function makeRequest(id = 'def-1'): [NextRequest, { params: Promise<{ id: string }> }] {
  const req = new NextRequest(
    `http://localhost/api/reports/definitions/${id}/publish`,
    { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } },
  );
  return [req, { params: Promise.resolve({ id }) }];
}

// ─── Tests ────────────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.clearAllMocks();
  mockCtx.user = undefined;
  mockPublishDefinitionService.mockResolvedValue(publishedDefinition);
});

describe('POST /api/reports/definitions/[id]/publish', () => {
  it('returns 200 with the published definition on success', async () => {
    const [req, ctx] = makeRequest();
    const res = await POST(req, ctx);

    expect(res.status).toBe(200);
    const data = await res.json() as typeof publishedDefinition;
    expect(data.status).toBe('published');
    expect(data.id).toBe('def-1');
  });

  it('calls publishDefinitionService with the correct id', async () => {
    const [req, ctx] = makeRequest('test-def-id');
    await POST(req, ctx);

    expect(mockPublishDefinitionService).toHaveBeenCalledWith(
      expect.anything(),
      'test-def-id',
    );
  });

  it('returns 401 when unauthenticated', async () => {
    const { requireAuth } = await import('@/server/http/with-auth');
    const { UnauthorizedError } = await import('@/server/http/errors');
    vi.mocked(requireAuth).mockRejectedValueOnce(new UnauthorizedError());

    const [req, ctx] = makeRequest();
    const res = await POST(req, ctx);

    expect(res.status).toBe(401);
  });

  it('returns 404 when definition is not found', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    mockPublishDefinitionService.mockRejectedValueOnce(
      new NotFoundError('report_definition_not_found'),
    );

    const [req, ctx] = makeRequest('nonexistent-id');
    const res = await POST(req, ctx);

    expect(res.status).toBe(404);
  });

  it('returns 500 on unexpected errors', async () => {
    mockPublishDefinitionService.mockRejectedValueOnce(new Error('db crash'));

    const [req, ctx] = makeRequest();
    const res = await POST(req, ctx);

    expect(res.status).toBe(500);
  });
});
