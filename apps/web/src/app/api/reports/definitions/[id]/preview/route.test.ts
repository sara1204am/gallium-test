/**
 * Tests for GET /api/reports/definitions/[id]/preview
 *
 * Mocks:
 *  - @/server/http/with-auth (withAuth + requireAuth passthrough)
 *  - @/server/http/context (buildContext, extractIp)
 *  - @/server/repositories/report-definition.repository (findDefinitionById)
 *  - @/server/reports/definition.renderer (renderCanvas)
 *
 * Covers:
 *  1. 200 with HTML content-type when definition exists.
 *  2. 404 when definition is not found.
 *  3. 401 when unauthenticated.
 *  4. 500 on unexpected renderer error.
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

const mockFindDefinitionById = vi.fn();

vi.mock('@/server/repositories/report-definition.repository', () => ({
  findDefinitionById: (...args: unknown[]) => mockFindDefinitionById(...args),
}));

const mockRenderCanvas = vi.fn();

vi.mock('@/server/reports/definition.renderer', () => ({
  renderCanvas: (...args: unknown[]) => mockRenderCanvas(...args),
}));

vi.mock('@/server/auth/csrf', () => ({
  verifyCsrf: vi.fn(),
}));

// ─── Import route AFTER mocks ─────────────────────────────────────────────────

import { GET, POST } from './route';

// ─── Helpers ─────────────────────────────────────────────────────────────────

const blankCanvasRow = {
  id: 'def-1',
  name: 'Test Report',
  canvas: {
    schemaVersion: 1,
    page: { size: 'A4', orientation: 'portrait', margins: { top: 40, right: 40, bottom: 40, left: 40 } },
    dataSources: [],
    variables: [],
    bands: [
      { kind: 'title', height: 80, elements: [] },
      { kind: 'pageHeader', height: 30, elements: [] },
      { kind: 'detail', height: 28, elements: [] },
      { kind: 'summary', height: 60, elements: [] },
      { kind: 'pageFooter', height: 30, elements: [] },
    ],
  },
  status: 'draft',
};

function makeRequest(id = 'def-1'): [NextRequest, { params: Promise<{ id: string }> }] {
  const req = new NextRequest(
    `http://localhost/api/reports/definitions/${id}/preview`,
    { method: 'GET' },
  );
  return [req, { params: Promise.resolve({ id }) }];
}

// ─── Tests ────────────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.clearAllMocks();
  mockCtx.user = undefined;
});

describe('GET /api/reports/definitions/[id]/preview', () => {
  it('returns 200 with text/html when definition exists', async () => {
    mockFindDefinitionById.mockResolvedValue(blankCanvasRow);
    mockRenderCanvas.mockResolvedValue('<html><body>Test Report</body></html>');

    const [req, ctx] = makeRequest();
    const res = await GET(req, ctx);

    expect(res.status).toBe(200);
    const contentType = res.headers.get('content-type');
    expect(contentType).toContain('text/html');
  });

  it('returns the rendered HTML body', async () => {
    const expectedHtml = '<!DOCTYPE html><html><body>Report HTML</body></html>';
    mockFindDefinitionById.mockResolvedValue(blankCanvasRow);
    mockRenderCanvas.mockResolvedValue(expectedHtml);

    const [req, ctx] = makeRequest();
    const res = await GET(req, ctx);
    const body = await res.text();

    expect(body).toBe(expectedHtml);
  });

  it('parses overrides matching params[...] from searchParams and passes them to renderCanvas', async () => {
    mockFindDefinitionById.mockResolvedValue(blankCanvasRow);
    mockRenderCanvas.mockResolvedValue('<html><body>Report HTML</body></html>');

    const req = new NextRequest(
      'http://localhost/api/reports/definitions/def-1/preview?params[beneficiary.firstName]=John&params[office.name]=HQ',
      { method: 'GET' },
    );
    const ctx = { params: Promise.resolve({ id: 'def-1' }) };

    const res = await GET(req, ctx);
    expect(res.status).toBe(200);
    expect(mockRenderCanvas).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({
        params: {
          'beneficiary.firstName': 'John',
          'office.name': 'HQ',
        },
      }),
    );
  });

  it('returns 404 when the definition does not exist', async () => {
    mockFindDefinitionById.mockResolvedValue(null);

    const [req, ctx] = makeRequest('nonexistent-id');
    const res = await GET(req, ctx);

    expect(res.status).toBe(404);
  });

  it('returns 401 when unauthenticated', async () => {
    const { requireAuth } = await import('@/server/http/with-auth');
    const { UnauthorizedError } = await import('@/server/http/errors');
    vi.mocked(requireAuth).mockRejectedValueOnce(new UnauthorizedError());

    const [req, ctx] = makeRequest();
    const res = await GET(req, ctx);

    expect(res.status).toBe(401);
  });

  it('returns 500 when renderer throws unexpectedly', async () => {
    mockFindDefinitionById.mockResolvedValue(blankCanvasRow);
    mockRenderCanvas.mockRejectedValue(new Error('renderer crash'));

    const [req, ctx] = makeRequest();
    const res = await GET(req, ctx);

    expect(res.status).toBe(500);
  });

  it('sets X-Frame-Options: SAMEORIGIN for iframe embedding', async () => {
    mockFindDefinitionById.mockResolvedValue(blankCanvasRow);
    mockRenderCanvas.mockResolvedValue('<html></html>');

    const [req, ctx] = makeRequest();
    const res = await GET(req, ctx);

    expect(res.headers.get('x-frame-options')).toBe('SAMEORIGIN');
  });
});

// ─── POST — live preview of the in-editor canvas ──────────────────────────────

function makePostRequest(body: unknown): NextRequest {
  return new NextRequest(
    'http://localhost/api/reports/definitions/def-1/preview',
    {
      method: 'POST',
      body: JSON.stringify(body),
      headers: { 'content-type': 'application/json' },
    },
  );
}

describe('POST /api/reports/definitions/[id]/preview', () => {
  it('returns 200 with { html } for a valid canvas body', async () => {
    mockRenderCanvas.mockResolvedValue('<html><body>Preview</body></html>');

    const res = await POST(makePostRequest({ canvas: blankCanvasRow.canvas }), { params: Promise.resolve({ id: 'def-1' }) });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { html: string };
    expect(body.html).toContain('Preview');
  });

  it('returns 400 when the canvas body is missing or invalid', async () => {
    const res = await POST(makePostRequest({ canvas: { not: 'a canvas' } }), { params: Promise.resolve({ id: 'def-1' }) });
    expect(res.status).toBe(400);
  });

  it('returns 401 when unauthenticated', async () => {
    const { requireAuth } = await import('@/server/http/with-auth');
    const { UnauthorizedError } = await import('@/server/http/errors');
    vi.mocked(requireAuth).mockRejectedValueOnce(new UnauthorizedError());

    const res = await POST(makePostRequest({ canvas: blankCanvasRow.canvas }), { params: Promise.resolve({ id: 'def-1' }) });
    expect(res.status).toBe(401);
  });
});
