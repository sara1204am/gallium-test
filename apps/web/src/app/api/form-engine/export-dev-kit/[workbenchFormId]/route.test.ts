import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

// ── harness mocks (mirrors app/api/**/route.test.ts) ──────────────────────────
const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const findUnique = vi.fn();
const mockCtx = {
  requestId: 'test-request-id', ip: '127.0.0.1',
  prisma: { fe_workbench_form: { findUnique: (...a: unknown[]) => findUnique(...a) } },
  redis: {}, logger: mockLogger,
} as unknown as RequestContext;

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

// enforceFe runs for real; mock the underlying Casbin enforce.
const enforce = vi.fn();
vi.mock('@/server/auth/acl', () => ({ enforce: (...a: unknown[]) => enforce(...a) }));

const WF_ID = 'wf-1';
const params = Promise.resolve({ workbenchFormId: WF_ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/form-engine/export-dev-kit/${WF_ID}`), { params });
}

describe('GET /api/form-engine/export-dev-kit/[workbenchFormId]', () => {
  beforeEach(() => {
    findUnique.mockReset();
    enforce.mockReset().mockResolvedValue(true);
  });

  it('streams a ZIP (200, application/zip) for an existing form', async () => {
    findUnique.mockResolvedValue({ id: WF_ID, formId: 'my-form', title: 'My Form', schema: [], currentVersion: 3 });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/zip');
    expect(res.headers.get('content-disposition')).toContain('my-form-dev-kit.zip');
    expect(enforce).toHaveBeenCalledWith(['admin'], 'form-engine', 'read');
    expect(findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: WF_ID } }));
    expect((await res.arrayBuffer()).byteLength).toBeGreaterThan(0);
  });

  it('maps a missing form to 404 (NotFoundError)', async () => {
    findUnique.mockResolvedValue(null);
    expect((await callGet()).status).toBe(404);
  });

  it('maps a Casbin denial to 403', async () => {
    enforce.mockResolvedValue(false);
    expect((await callGet()).status).toBe(403);
    expect(findUnique).not.toHaveBeenCalled();
  });
});
