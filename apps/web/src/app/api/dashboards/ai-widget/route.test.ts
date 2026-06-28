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

const generateHeuristicSpec = vi.fn();
vi.mock('@ga10/shared', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@ga10/shared')>();
  return { ...actual, generateHeuristicSpec: (...a: unknown[]) => generateHeuristicSpec(...a) };
});

function callPost(body: unknown): Promise<Response> {
  return import('./route').then(({ POST }) =>
    POST(new NextRequest('http://localhost/api/dashboards/ai-widget', {
      method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
    }), { params: Promise.resolve({}) }),
  );
}

describe('POST /api/dashboards/ai-widget', () => {
  beforeEach(() => generateHeuristicSpec.mockReset());

  it('returns the generated spec (200)', async () => {
    generateHeuristicSpec.mockReturnValue({ viz: 'metric' });
    const res = await callPost({ prompt: 'active cases', widgetType: 'auto' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ spec: { viz: 'metric' } });
  });

  it('400 on an invalid widgetType', async () => {
    const res = await callPost({ prompt: 'x', widgetType: 'bogus' });
    expect(res.status).toBe(400);
    expect(generateHeuristicSpec).not.toHaveBeenCalled();
  });
});
