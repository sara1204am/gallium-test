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

const moveOfficeService = vi.fn();
vi.mock('@/server/services/office.service', () => ({
  moveOfficeService: (...a: unknown[]) => moveOfficeService(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const params = Promise.resolve({ id: ID });
const url = `http://localhost/api/admin/offices/${ID}/move`;

async function callPut(body: unknown): Promise<Response> {
  const { PUT } = await import('./route');
  const req = new NextRequest(url, {
    method: 'PUT', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PUT(req, { params });
}

describe('PUT /api/admin/offices/[id]/move', () => {
  beforeEach(() => {
    moveOfficeService.mockReset();
  });

  it('moves the office under a new parent and returns 200', async () => {
    moveOfficeService.mockResolvedValue({ id: ID, parentId: 'office-9' });
    const res = await callPut({ parentId: 'office-9' });
    expect(res.status).toBe(200);
    expect(moveOfficeService).toHaveBeenCalledWith(mockCtx, ID, 'office-9');
  });

  it('accepts a null parent (move to root) and returns 200', async () => {
    moveOfficeService.mockResolvedValue({ id: ID, parentId: null });
    const res = await callPut({ parentId: null });
    expect(res.status).toBe(200);
    expect(moveOfficeService).toHaveBeenCalledWith(mockCtx, ID, null);
  });

  it('rejects an invalid body with 400 (parentId required)', async () => {
    const res = await callPut({ foo: 'bar' });
    expect(res.status).toBe(400);
    expect(moveOfficeService).not.toHaveBeenCalled();
  });

  it('maps a thrown service error to its status (409 cycle)', async () => {
    const { ConflictError } = await import('@/server/http/errors');
    moveOfficeService.mockRejectedValueOnce(new ConflictError('cycle'));
    expect((await callPut({ parentId: 'office-9' })).status).toBe(409);
  });
});
