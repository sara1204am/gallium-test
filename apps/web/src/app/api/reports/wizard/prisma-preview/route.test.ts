import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = {
  requestId: 'test-request-id', ip: '127.0.0.1',
  user: { id: 'user-1', roles: ['admin'] }, prisma: {}, redis: {}, logger: mockLogger,
} as unknown as RequestContext;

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

const executePrismaQuery = vi.fn();
vi.mock('@/server/reports/prisma-query', () => ({ executePrismaQuery: (...a: unknown[]) => executePrismaQuery(...a) }));
const coerceParams = vi.fn();
vi.mock('@/server/reports/params-validator', () => ({ coerceParams: (...a: unknown[]) => coerceParams(...a) }));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/reports/wizard/prisma-preview', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

const goodBody = { model: 'beneficiary', select: ['id', 'name'] };

describe('POST /api/reports/wizard/prisma-preview', () => {
  beforeEach(() => {
    executePrismaQuery.mockReset().mockResolvedValue([{ id: 1, name: 'Ada' }]);
    coerceParams.mockReset().mockReturnValue({});
  });

  it('returns rows + columns + totalRows (200)', async () => {
    const res = await callPost(goodBody);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.rows).toEqual([{ id: 1, name: 'Ada' }]);
    expect(body.columns).toEqual(['id', 'name']);
    expect(body.totalRows).toBe(1);
    expect(executePrismaQuery).toHaveBeenCalled();
  });

  it('400 for an invalid body (empty select)', async () => {
    const res = await callPost({ model: 'beneficiary', select: [] });
    expect(res.status).toBe(400);
    expect(executePrismaQuery).not.toHaveBeenCalled();
  });

  it('400 on invalid JSON', async () => {
    const { POST } = await import('./route');
    const req = new NextRequest('http://localhost/api/reports/wizard/prisma-preview', {
      method: 'POST', body: '{bad', headers: { 'content-type': 'application/json' },
    });
    expect((await POST(req, { params: Promise.resolve({}) })).status).toBe(400);
  });

  it('returns 200 with an error field when the query throws (soft-fail)', async () => {
    executePrismaQuery.mockRejectedValue(new Error('bad model'));
    const res = await callPost(goodBody);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.error).toBe('bad model');
    expect(body.rows).toEqual([]);
  });
});
