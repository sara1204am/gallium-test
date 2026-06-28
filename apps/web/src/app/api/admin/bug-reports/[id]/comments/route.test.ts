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

const addCommentService = vi.fn();
const listCommentsService = vi.fn();
vi.mock('@/server/services/bug-report.service', () => ({
  addCommentService: (...a: unknown[]) => addCommentService(...a),
  listCommentsService: (...a: unknown[]) => listCommentsService(...a),
}));

const ID = 'bug-1';
const params = Promise.resolve({ id: ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/admin/bug-reports/${ID}/comments`), { params });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/admin/bug-reports/${ID}/comments`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params });
}

describe('GET/POST /api/admin/bug-reports/[id]/comments', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    addCommentService.mockReset();
    listCommentsService.mockReset();
  });

  it('GET lists comments (200)', async () => {
    listCommentsService.mockResolvedValue([{ id: 'c1' }]);
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ comments: [{ id: 'c1' }] });
    expect(listCommentsService).toHaveBeenCalledWith(mockCtx, ID);
  });

  it('GET returns 403 when the permission check denies', async () => {
    enforce.mockResolvedValue(false);
    expect((await callGet()).status).toBe(403);
    expect(listCommentsService).not.toHaveBeenCalled();
  });

  it('POST adds a comment and returns 201 with parsed content', async () => {
    addCommentService.mockResolvedValue({ id: 'c2', content: 'hi' });
    const res = await callPost({ content: 'hi' });
    expect(res.status).toBe(201);
    expect(addCommentService).toHaveBeenCalledWith(mockCtx, { id: ID, userId: 'user-1', content: 'hi' });
  });

  it('POST rejects empty content with 400', async () => {
    const res = await callPost({ content: '' });
    expect(res.status).toBe(400);
    expect(addCommentService).not.toHaveBeenCalled();
  });
});
