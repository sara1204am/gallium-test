import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// ── harness mocks (mirrors app/api/**/route.test.ts) ──────────────────────────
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

const enforce = vi.fn();
vi.mock('@/server/auth/acl', () => ({ enforce: (...a: unknown[]) => enforce(...a) }));

const logViewService = vi.fn();
vi.mock('@/server/services/library.service', () => ({
  logViewService: (...a: unknown[]) => logViewService(...a),
}));

const listAccessLogs = vi.fn();
// The repository is imported here AND (for LIBRARY_TYPES/LIBRARY_STATUSES) by the
// library Zod schema pulled in transitively — re-export those enums so the schema
// module still parses under the mock.
vi.mock('@/server/repositories/library.repository', () => ({
  listAccessLogs: (...a: unknown[]) => listAccessLogs(...a),
  LIBRARY_TYPES: ['document', 'image', 'audio', 'video', 'link', 'embed'] as const,
  LIBRARY_STATUSES: ['draft', 'published', 'archived'] as const,
}));

const ID = '11111111-1111-1111-1111-111111111111';
const params = Promise.resolve({ id: ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/library/${ID}/log`), { params });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/library/${ID}/log`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params });
}

describe('GET/POST /api/library/[id]/log', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    logViewService.mockReset().mockResolvedValue(undefined);
    listAccessLogs.mockReset();
  });

  it('GET returns logs with masked IPv4 (200)', async () => {
    listAccessLogs.mockResolvedValue({ items: [{ id: 'l1', ipAddress: '10.0.0.7' }], nextCursor: null });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ items: [{ id: 'l1', ipAddress: '10.0.0.*' }], nextCursor: null });
    expect(listAccessLogs).toHaveBeenCalledWith(mockCtx.prisma, ID, undefined);
  });

  it('GET denies without library:write (403)', async () => {
    enforce.mockResolvedValue(false);
    expect((await callGet()).status).toBe(403);
    expect(listAccessLogs).not.toHaveBeenCalled();
  });

  it('POST records the view (200) and calls the service with the action type', async () => {
    const res = await callPost({ actionType: 'download' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(logViewService).toHaveBeenCalledWith(mockCtx, ['admin'], ID, 'download');
  });

  it('POST rejects an invalid action type with 400', async () => {
    const res = await callPost({ actionType: 'nope' });
    expect(res.status).toBe(400);
    expect(logViewService).not.toHaveBeenCalled();
  });
});
