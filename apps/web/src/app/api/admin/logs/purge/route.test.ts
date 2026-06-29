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
    sub: 'user-1', email: 'staff@example.com', roles: ['super_admin'], officeIds: ['office-1'],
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

const purgeLogsService = vi.fn();
vi.mock('@/server/services/log-purge.service', () => ({
  purgeLogsService: (...a: unknown[]) => purgeLogsService(...a),
}));

const goodBody = {
  model: 'system_log',
  from: '2026-01-01T00:00:00.000Z',
  to: '2026-02-01T00:00:00.000Z',
  fileName: 'jan-2026.json',
  reason: 'GDPR retention purge',
};

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/admin/logs/purge', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('POST /api/admin/logs/purge', () => {
  beforeEach(() => purgeLogsService.mockReset());

  it('archives + deletes and returns the service result (200)', async () => {
    purgeLogsService.mockResolvedValue({ archived: 12, deleted: 12 });
    const res = await callPost(goodBody);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ archived: 12, deleted: 12 });
    expect(purgeLogsService).toHaveBeenCalledWith(mockCtx, expect.objectContaining(goodBody));
  });

  it('rejects an unknown model enum with 400 (never calls the service)', async () => {
    const res = await callPost({ ...goodBody, model: 'not_a_table' });
    expect(res.status).toBe(400);
    expect(purgeLogsService).not.toHaveBeenCalled();
  });

  it('rejects a too-short reason with 400 (never calls the service)', async () => {
    const res = await callPost({ ...goodBody, reason: 'no' });
    expect(res.status).toBe(400);
    expect(purgeLogsService).not.toHaveBeenCalled();
  });

  it('returns 400 on a non-JSON body', async () => {
    const { POST } = await import('./route');
    const req = new NextRequest('http://localhost/api/admin/logs/purge', {
      method: 'POST', body: 'not json', headers: { 'content-type': 'application/json' },
    });
    const res = await POST(req, { params: Promise.resolve({}) });
    expect(res.status).toBe(400);
    expect(purgeLogsService).not.toHaveBeenCalled();
  });

  it('maps a thrown HttpError from the service', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    purgeLogsService.mockRejectedValueOnce(new ForbiddenError('forbidden'));
    expect((await callPost(goodBody)).status).toBe(403);
  });
});
