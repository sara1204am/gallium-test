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

const bulkPositionService = vi.fn();
vi.mock('@/server/services/beneficiary-note.service', () => ({
  bulkPositionService: (...a: unknown[]) => bulkPositionService(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const params = Promise.resolve({ id: ID });

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/beneficiaries/${ID}/notes/bulk-position`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params });
}

describe('POST /api/beneficiaries/[id]/notes/bulk-position', () => {
  beforeEach(() => {
    bulkPositionService.mockReset().mockResolvedValue([{ id: 'n-1', x: 5 }]);
  });

  it('persists positions and returns the refreshed rows (200)', async () => {
    const res = await callPost({ notes: [{ id: 'n-1', x: 5, y: 6 }] });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ rows: [{ id: 'n-1', x: 5 }] });
    expect(bulkPositionService).toHaveBeenCalledWith(mockCtx, ID, { notes: [{ id: 'n-1', x: 5, y: 6 }] });
  });

  it('rejects an empty notes array (.min(1)) with 400', async () => {
    const res = await callPost({ notes: [] });
    expect(res.status).toBe(400);
    expect(bulkPositionService).not.toHaveBeenCalled();
  });

  it('rejects invalid JSON with 400', async () => {
    const { POST } = await import('./route');
    const req = new NextRequest(`http://localhost/api/beneficiaries/${ID}/notes/bulk-position`, {
      method: 'POST', body: 'x', headers: { 'content-type': 'application/json' },
    });
    expect((await POST(req, { params })).status).toBe(400);
  });

  it('maps a service ForbiddenError to 403', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    bulkPositionService.mockRejectedValue(new ForbiddenError('forbidden'));
    expect((await callPost({ notes: [{ id: 'n-1', x: 5, y: 6 }] })).status).toBe(403);
  });
});
