import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

// ── prisma stub (responses route resolves wb → definition directly) ───────────
const wbFindFirst = vi.fn();
const defFindUnique = vi.fn();
const mockPrisma = {
  fe_workbench_form: { findFirst: (...a: unknown[]) => wbFindFirst(...a) },
  form_definition: { findUnique: (...a: unknown[]) => defFindUnique(...a) },
};

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: mockPrisma, redis: {}, logger: mockLogger } as unknown as RequestContext;

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

vi.mock('@/server/http/with-auth', () => {
  const requireAuth = vi.fn().mockResolvedValue({
    sub: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: ['office-1'],
  });
  // biome-ignore lint/suspicious/noExplicitAny: test harness passthrough mirroring the wrapper's generic signature.
  const withAuth = (handler: any) => async (req: any, routeCtx?: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError, ValidationError } = await import('@/server/http/errors');
    const { ZodError } = await import('zod');
    try {
      const claims = await requireAuth(req);
      const params = routeCtx?.params ? await routeCtx.params : {};
      return await handler({ req, ctx: mockCtx, claims, params });
    } catch (e) {
      if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { requireAuth, withAuth };
});

vi.mock('@/server/auth/acl', () => ({ enforce: vi.fn().mockResolvedValue(true) }));

const listResponses = vi.fn();
vi.mock('@/server/services/form.service', () => ({
  listResponses: (...a: unknown[]) => listResponses(...a),
}));

const FORM_ID = 'wf-1';
const params = Promise.resolve({ formId: FORM_ID });

async function callGet(query = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/form-engine/workbench-forms/${FORM_ID}/responses${query}`), { params });
}

describe('GET /api/form-engine/workbench-forms/[formId]/responses', () => {
  beforeEach(() => {
    wbFindFirst.mockReset();
    defFindUnique.mockReset();
    listResponses.mockReset();
  });

  it('returns the response list (200) with parsed pagination', async () => {
    wbFindFirst.mockResolvedValue({ id: FORM_ID, uid: 'abc123' });
    defFindUnique.mockResolvedValue({ id: 'def-1' });
    listResponses.mockResolvedValue({ items: [{ id: 'r1' }], total: 1 });
    const res = await callGet('?limit=10&offset=5');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ items: [{ id: 'r1' }], total: 1 });
    expect(listResponses).toHaveBeenCalledWith(mockCtx, ['admin'], 'def-1', { limit: 10, offset: 5 });
  });

  it('returns an empty list when the workbench form has no uid (never published)', async () => {
    wbFindFirst.mockResolvedValue({ id: FORM_ID, uid: null });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ items: [], total: 0 });
    expect(listResponses).not.toHaveBeenCalled();
  });

  it('returns an empty list when no published definition exists', async () => {
    wbFindFirst.mockResolvedValue({ id: FORM_ID, uid: 'abc123' });
    defFindUnique.mockResolvedValue(null);
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ items: [], total: 0 });
    expect(listResponses).not.toHaveBeenCalled();
  });

  it('swallows a service NotFoundError into an empty list (no forbidden flash)', async () => {
    wbFindFirst.mockResolvedValue({ id: FORM_ID, uid: 'abc123' });
    defFindUnique.mockResolvedValue({ id: 'def-1' });
    const { NotFoundError } = await import('@/server/http/errors');
    listResponses.mockRejectedValue(new NotFoundError('form'));
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ items: [], total: 0 });
  });

  it('propagates a non-NotFound service error (e.g. 403)', async () => {
    wbFindFirst.mockResolvedValue({ id: FORM_ID, uid: 'abc123' });
    defFindUnique.mockResolvedValue({ id: 'def-1' });
    const { ForbiddenError } = await import('@/server/http/errors');
    listResponses.mockRejectedValue(new ForbiddenError('report_denied'));
    expect((await callGet()).status).toBe(403);
  });
});
