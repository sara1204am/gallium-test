/**
 * Tests for GET /api/forms/definitions
 *
 * Mocks:
 *  - @/server/http/with-auth (withAuth + requireAuth passthrough)
 *  - @/server/http/context (buildContext, extractIp)
 *  - @/server/services/form.service (listPublishedDefinitions)
 *
 * Covers:
 *  1. 401 when unauthenticated (requireAuth rejects).
 *  2. 403 when authenticated but ACL denies (`form:* read`).
 *  3. 200 + `{ items: SerializedFormDefinition[] }` when authorised.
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
  user: undefined as
    | { id: string; email: string; roles: string[]; officeIds: string[] }
    | undefined,
};

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

vi.mock('@/server/http/with-auth', () => {
  const requireAuth = vi.fn().mockResolvedValue({
    sub: 'user-1',
    email: 'test@example.com',
    roles: ['viewer'],
    officeIds: ['office-1'],
  });
  const withAuth = (handler: any) => async (req: any, routeCtx?: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError, ValidationError } = await import('@/server/http/errors');
    const { ZodError } = await import('zod');
    try {
      const claims = await requireAuth(req);
      const ctx = {
        ...mockCtx,
        user: {
          id: claims.sub,
          email: claims.email,
          roles: claims.roles,
          officeIds: claims.officeIds,
        },
      };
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

vi.mock('@/server/services/form.service', () => ({
  listPublishedDefinitions: vi.fn(),
}));

import { GET } from './route';
import { listPublishedDefinitions } from '@/server/services/form.service';
import { ForbiddenError } from '@/server/http/errors';

// ─── Helpers ─────────────────────────────────────────────────────────────────

function makeRequest(): NextRequest {
  return new NextRequest('http://localhost/api/forms/definitions', {
    method: 'GET',
  });
}

import type { SerializedFormDefinition } from '@ga10/shared';

const fakeDefinition: SerializedFormDefinition = {
  formId: 'f1',
  version: 3,
  schema: {
    code: 'intake',
    title: 'Intake',
    fields: [
      { name: 'firstName', type: 'text', required: true },
    ],
  },
};

// ─── Tests ────────────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.clearAllMocks();
  mockCtx.user = undefined;
});

describe('GET /api/forms/definitions', () => {
  it('returns 401 when authentication fails', async () => {
    const { requireAuth } = await import('@/server/http/with-auth');
    const { UnauthorizedError } = await import('@/server/http/errors');
    vi.mocked(requireAuth).mockRejectedValueOnce(new UnauthorizedError());

    const res = await GET(makeRequest(), { params: Promise.resolve({}) });
    expect(res.status).toBe(401);
  });

  it('returns 403 when ACL denies the form:* read', async () => {
    vi.mocked(listPublishedDefinitions).mockRejectedValueOnce(
      new ForbiddenError('forbidden'),
    );

    const res = await GET(makeRequest(), { params: Promise.resolve({}) });
    expect(res.status).toBe(403);
  });

  it('returns 200 with { items: SerializedFormDefinition[] } when authorised', async () => {
    vi.mocked(listPublishedDefinitions).mockResolvedValueOnce([fakeDefinition]);

    const res = await GET(makeRequest(), { params: Promise.resolve({}) });
    expect(res.status).toBe(200);

    const body = (await res.json()) as {
      items: Array<{
        formId: string;
        version: number;
        schema: { code: string; title?: string; fields: unknown[] };
      }>;
    };
    expect(Array.isArray(body.items)).toBe(true);
    expect(body.items).toHaveLength(1);
    const entry = body.items[0]!;
    expect(entry.formId).toBe('f1');
    expect(entry.version).toBe(3);
    expect(entry.schema.code).toBe('intake');
    expect(Array.isArray(entry.schema.fields)).toBe(true);
  });
});
