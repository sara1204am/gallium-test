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

const closePreconditionsService = vi.fn();
const closeCaseService = vi.fn();
const reopenCaseService = vi.fn();
const archiveCaseService = vi.fn();
const unarchiveCaseService = vi.fn();
vi.mock('@/server/services/beneficiary-case.service', () => ({
  closePreconditionsService: (...a: unknown[]) => closePreconditionsService(...a),
  closeCaseService: (...a: unknown[]) => closeCaseService(...a),
  reopenCaseService: (...a: unknown[]) => reopenCaseService(...a),
  archiveCaseService: (...a: unknown[]) => archiveCaseService(...a),
  unarchiveCaseService: (...a: unknown[]) => unarchiveCaseService(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const params = Promise.resolve({ id: ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/beneficiaries/${ID}/case`), { params });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/beneficiaries/${ID}/case`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params });
}

describe('GET/POST /api/beneficiaries/[id]/case', () => {
  beforeEach(() => {
    closePreconditionsService.mockReset().mockResolvedValue({ canClose: true });
    closeCaseService.mockReset().mockResolvedValue({ status: 'closed' });
    reopenCaseService.mockReset().mockResolvedValue({ status: 'open' });
    archiveCaseService.mockReset().mockResolvedValue({ status: 'archived' });
    unarchiveCaseService.mockReset().mockResolvedValue({ status: 'open' });
  });

  it('GET returns the close preconditions (200)', async () => {
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ canClose: true });
    expect(closePreconditionsService).toHaveBeenCalledWith(mockCtx, ID);
  });

  it('POST close calls the service with the reason (200)', async () => {
    const res = await callPost({ action: 'close', reason: 'done' });
    expect(res.status).toBe(200);
    expect(closeCaseService).toHaveBeenCalledWith(mockCtx, ID, 'done');
  });

  it('POST reopen calls reopenCaseService', async () => {
    const res = await callPost({ action: 'reopen' });
    expect(res.status).toBe(200);
    expect(reopenCaseService).toHaveBeenCalledWith(mockCtx, ID);
  });

  it('POST rejects an unknown action with 400', async () => {
    const res = await callPost({ action: 'frobnicate' });
    expect(res.status).toBe(400);
    expect(closeCaseService).not.toHaveBeenCalled();
  });

  it('POST maps a service ForbiddenError to 403', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    archiveCaseService.mockRejectedValue(new ForbiddenError('forbidden'));
    expect((await callPost({ action: 'archive' })).status).toBe(403);
  });
});
