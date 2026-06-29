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

const restoreVersion = vi.fn();
vi.mock('@/server/services/library.service', () => ({
  restoreVersion: (...a: unknown[]) => restoreVersion(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const VERSION_ID = '22222222-2222-2222-2222-222222222222';
const params = Promise.resolve({ id: ID, versionId: VERSION_ID });

async function callPost(): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(
    `http://localhost/api/library/${ID}/versions/${VERSION_ID}/restore`,
    { method: 'POST' },
  );
  return POST(req, { params });
}

describe('POST /api/library/[id]/versions/[versionId]/restore', () => {
  beforeEach(() => {
    restoreVersion.mockReset();
    mockLogger.error.mockReset();
  });

  it('restores a version and wraps the item (200)', async () => {
    restoreVersion.mockResolvedValue({ id: ID, name: 'Doc' });
    const res = await callPost();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ item: { id: ID, name: 'Doc' } });
    expect(restoreVersion).toHaveBeenCalledWith(mockCtx, ['admin'], 'user-1', ID, VERSION_ID);
  });

  it('maps a service NotFoundError to 404 via in-handler catch', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    restoreVersion.mockRejectedValueOnce(new NotFoundError('version_not_found'));
    expect((await callPost()).status).toBe(404);
  });

  it('maps a non-HttpError to a 500 and logs it', async () => {
    restoreVersion.mockRejectedValueOnce(new Error('boom'));
    const res = await callPost();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: { code: 'internal' } });
    expect(mockLogger.error).toHaveBeenCalled();
  });
});
