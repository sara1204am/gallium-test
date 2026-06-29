import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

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

const resolveForm = vi.fn();
vi.mock('@/server/services/form-engine/resolver.service', () => ({
  resolveForm: (...a: unknown[]) => resolveForm(...a),
}));

const FORM_ID = 'form-1';
const params = Promise.resolve({ formId: FORM_ID });

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/form-engine/resolve/${FORM_ID}${qs}`), { params });
}

describe('GET /api/form-engine/resolve/[formId]', () => {
  beforeEach(() => {
    resolveForm.mockReset();
  });

  it('resolves the form payload (200) passing through query', async () => {
    resolveForm.mockResolvedValue({ schema: {}, catalogs: [] });
    const res = await callGet('?recordId=r1&recordModel=beneficiary');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ schema: {}, catalogs: [] });
    expect(resolveForm).toHaveBeenCalledWith(mockCtx, FORM_ID, { recordId: 'r1', recordModel: 'beneficiary' });
  });

  it('maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    resolveForm.mockRejectedValueOnce(new NotFoundError('form'));
    expect((await callGet()).status).toBe(404);
  });
});
