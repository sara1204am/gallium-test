import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

// ── prisma stub (data-source route reads ctx.prisma directly) ─────────────────
const formFindUnique = vi.fn();
const pivotFindUnique = vi.fn();
const mockPrisma = {
  form_definition: { findUnique: (...a: unknown[]) => formFindUnique(...a) },
  form_pivot_meta: { findUnique: (...a: unknown[]) => pivotFindUnique(...a) },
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

const FORM_ID = 'form-1';
const params = Promise.resolve({ formId: FORM_ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/form-engine/workbench-forms/${FORM_ID}/data-source`), { params });
}

describe('GET /api/form-engine/workbench-forms/[formId]/data-source', () => {
  beforeEach(() => {
    formFindUnique.mockReset();
    pivotFindUnique.mockReset();
  });

  it('returns a data-source descriptor (200) with mapped columns', async () => {
    formFindUnique.mockResolvedValue({ id: FORM_ID, slug: 'intake', name: 'Intake Form' });
    pivotFindUnique.mockResolvedValue({
      viewName: 'form_pivot_intake',
      fieldKeys: ['age', 'consent'],
      fieldTypes: { age: 'NUMERIC', consent: 'BOOLEAN' },
      lastRefreshedAt: null,
      refreshStatus: 'ok',
    });
    const res = await callGet();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.queryKey).toBe('form_pivot_intake');
    expect(body.viewName).toBe('form_pivot_intake');
    expect(body.columns).toEqual(
      expect.arrayContaining([
        { key: 'age', label: 'age', type: 'number' },
        { key: 'consent', label: 'consent', type: 'boolean' },
      ]),
    );
    expect(formFindUnique).toHaveBeenCalledWith({
      where: { id: FORM_ID },
      select: { id: true, slug: true, name: true },
    });
  });

  it('returns 404 when the form is not found', async () => {
    formFindUnique.mockResolvedValue(null);
    expect((await callGet()).status).toBe(404);
    expect(pivotFindUnique).not.toHaveBeenCalled();
  });

  it('returns 404 when no pivot meta exists (not yet published)', async () => {
    formFindUnique.mockResolvedValue({ id: FORM_ID, slug: 'intake', name: 'Intake Form' });
    pivotFindUnique.mockResolvedValue(null);
    expect((await callGet()).status).toBe(404);
  });
});
