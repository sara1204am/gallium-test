import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger } as unknown as RequestContext;

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

vi.mock('@/server/http/with-auth', () => {
  // biome-ignore lint/suspicious/noExplicitAny: test harness passthrough mirroring the wrapper's generic signature.
  const withAuth = (handler: any) => async (req: any, routeCtx?: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError, ValidationError } = await import('@/server/http/errors');
    const { ZodError } = await import('zod');
    const claims = { sub: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: ['office-1'] };
    try {
      const params = routeCtx?.params ? await routeCtx.params : {};
      return await handler({ req, ctx: mockCtx, claims, params });
    } catch (e) {
      if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { withAuth, requireAuth: vi.fn() };
});

const enforce = vi.fn().mockResolvedValue(true);
vi.mock('@/server/auth/acl', () => ({ enforce: (...a: unknown[]) => enforce(...a) }));

const updateStatusService = vi.fn();
vi.mock('@/server/services/bug-report.service', () => ({
  updateStatusService: (...a: unknown[]) => updateStatusService(...a),
}));

const ID = 'bug-1';
const params = Promise.resolve({ id: ID });

async function callPatch(body: unknown): Promise<Response> {
  const { PATCH } = await import('./route');
  const req = new NextRequest(`http://localhost/api/admin/bug-reports/${ID}/status`, {
    method: 'PATCH', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PATCH(req, { params });
}

describe('PATCH /api/admin/bug-reports/[id]/status', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    updateStatusService.mockReset();
  });

  it('updates the status and returns 200 with parsed body', async () => {
    updateStatusService.mockResolvedValue({ id: ID, status: 'resolved' });
    const res = await callPatch({ status: 'resolved', adminNote: 'fixed' });
    expect(res.status).toBe(200);
    expect(updateStatusService).toHaveBeenCalledWith(mockCtx, {
      id: ID, userId: 'user-1', newStatus: 'resolved', adminNote: 'fixed',
    });
  });

  it('returns 403 when the permission check denies', async () => {
    enforce.mockResolvedValue(false);
    expect((await callPatch({ status: 'resolved' })).status).toBe(403);
    expect(updateStatusService).not.toHaveBeenCalled();
  });

  it('rejects an unknown field (.strict) with 400', async () => {
    const res = await callPatch({ status: 'resolved', bogus: 1 });
    expect(res.status).toBe(400);
    expect(updateStatusService).not.toHaveBeenCalled();
  });

  it('maps a service ConflictError (illegal transition) to 409', async () => {
    const { ConflictError } = await import('@/server/http/errors');
    updateStatusService.mockRejectedValue(new ConflictError('illegal_transition'));
    expect((await callPatch({ status: 'open' })).status).toBe(409);
  });
});
