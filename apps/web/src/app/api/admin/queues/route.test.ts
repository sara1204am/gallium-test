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

const getJobCounts = vi.fn();
const isPaused = vi.fn();
vi.mock('@/server/queues/monitored', () => ({
  MONITORED_QUEUES: [
    { name: 'ocr', queue: { getJobCounts: (...a: unknown[]) => getJobCounts(...a), isPaused: () => isPaused() } },
  ],
}));

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest('http://localhost/api/admin/queues'), { params: Promise.resolve({}) });
}

describe('GET /api/admin/queues', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    getJobCounts.mockReset();
    isPaused.mockReset();
  });

  it('aggregates per-queue counts (200) with defaults for missing states', async () => {
    getJobCounts.mockResolvedValue({ active: 2, waiting: 5 });
    isPaused.mockResolvedValue(false);
    const res = await callGet();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.queues).toEqual([
      { name: 'ocr', active: 2, waiting: 5, delayed: 0, paused: 0, completed: 0, failed: 0, isPaused: false },
    ]);
  });

  it('returns 403 when the ACL check denies', async () => {
    enforce.mockResolvedValue(false);
    expect((await callGet()).status).toBe(403);
    expect(getJobCounts).not.toHaveBeenCalled();
  });
});
