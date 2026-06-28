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

const assignBugService = vi.fn();
vi.mock('@/server/services/bug-report.service', () => ({
  assignBugService: (...a: unknown[]) => assignBugService(...a),
}));

const ID = 'bug-1';
const params = Promise.resolve({ id: ID });

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/admin/bug-reports/${ID}/assign`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params });
}

describe('POST /api/admin/bug-reports/[id]/assign', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    assignBugService.mockReset();
  });

  it('assigns and returns 201 with parsed body mapped to service args', async () => {
    assignBugService.mockResolvedValue({ id: 'a1' });
    const res = await callPost({ assigneeEmail: 'dev@example.com', assigneeName: 'Dev' });
    expect(res.status).toBe(201);
    expect(assignBugService).toHaveBeenCalledWith(mockCtx, {
      id: ID, email: 'dev@example.com', name: 'Dev', assignedById: 'user-1',
    });
  });

  it('returns 403 when the permission check denies', async () => {
    enforce.mockResolvedValue(false);
    expect((await callPost({ assigneeEmail: 'dev@example.com' })).status).toBe(403);
    expect(assignBugService).not.toHaveBeenCalled();
  });

  it('rejects a non-email assignee with 400', async () => {
    const res = await callPost({ assigneeEmail: 'not-an-email' });
    expect(res.status).toBe(400);
    expect(assignBugService).not.toHaveBeenCalled();
  });
});
