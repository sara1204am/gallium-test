import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// ── harness mocks (mirrors app/api/**/route.test.ts) ──────────────────────────
const findUnique = vi.fn();
const update = vi.fn();
const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = {
  requestId: 'test-request-id',
  ip: '127.0.0.1',
  prisma: { dms: { findUnique: (...a: unknown[]) => findUnique(...a), update: (...a: unknown[]) => update(...a) } },
  redis: {},
  logger: mockLogger,
};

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

const queueAdd = vi.fn();
vi.mock('@/server/queues/parse-doc.queue', () => ({
  parseDocQueue: { add: (...a: unknown[]) => queueAdd(...a) },
}));

const ID = '11111111-1111-1111-1111-111111111111';
const params = Promise.resolve({ id: ID });

async function callPost(): Promise<Response> {
  const { POST } = await import('./route');
  return POST(new NextRequest(`http://localhost/api/dms/${ID}/parse`, { method: 'POST' }), { params });
}

describe('POST /api/dms/[id]/parse', () => {
  beforeEach(() => {
    findUnique.mockReset();
    update.mockReset().mockResolvedValue({});
    queueAdd.mockReset().mockResolvedValue({ id: 'job-1' });
  });

  it('queues a parse job for a parseable PDF (200)', async () => {
    findUnique.mockResolvedValue({ id: ID, fileMime: 'application/pdf', filePath: 'x/y.pdf', fileName: 'y.pdf' });
    const res = await callPost();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ jobId: 'job-1', parseStatus: 'QUEUED' });
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: ID } }));
    expect(queueAdd).toHaveBeenCalledWith('parse', expect.objectContaining({ documentId: ID }));
  });

  it('returns 404 when the document is missing', async () => {
    findUnique.mockResolvedValue(null);
    expect((await callPost()).status).toBe(404);
    expect(queueAdd).not.toHaveBeenCalled();
  });

  it('returns 422 for an unsupported format', async () => {
    findUnique.mockResolvedValue({ id: ID, fileMime: 'image/png', filePath: 'x/y.png', fileName: 'y.png' });
    const res = await callPost();
    expect(res.status).toBe(422);
    expect(queueAdd).not.toHaveBeenCalled();
  });
});
