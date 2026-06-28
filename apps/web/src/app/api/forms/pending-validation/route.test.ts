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
  // biome-ignore lint/suspicious/noExplicitAny: test harness passthrough.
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

const listPendingValidation = vi.fn();
vi.mock('@/server/services/beneficiary-form.service', () => ({
  listPendingValidation: (...a: unknown[]) => listPendingValidation(...a),
}));

function callGet(qs: string): Promise<Response> {
  return import('./route').then(({ GET }) =>
    GET(new NextRequest(`http://localhost/api/forms/pending-validation${qs}`), { params: Promise.resolve({}) }),
  );
}

describe('GET /api/forms/pending-validation', () => {
  beforeEach(() => listPendingValidation.mockReset());

  it('returns pending validations (200)', async () => {
    listPendingValidation.mockResolvedValue({ rows: [{ id: 'a1' }] });
    const res = await callGet('?limit=20');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ rows: [{ id: 'a1' }] });
    expect(listPendingValidation).toHaveBeenCalledWith(mockCtx, { limit: 20 });
  });

  it('400 on an out-of-range limit', async () => {
    const res = await callGet('?limit=9999');
    expect(res.status).toBe(400);
    expect(listPendingValidation).not.toHaveBeenCalled();
  });
});
