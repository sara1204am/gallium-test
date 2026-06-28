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

const getProgressService = vi.fn();
const updateProgress = vi.fn();
vi.mock('@/server/services/library.service', () => ({
  getProgressService: (...a: unknown[]) => getProgressService(...a),
  updateProgress: (...a: unknown[]) => updateProgress(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const params = Promise.resolve({ id: ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/library/${ID}/progress`), { params });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/library/${ID}/progress`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params });
}

describe('GET/POST /api/library/[id]/progress', () => {
  beforeEach(() => {
    getProgressService.mockReset();
    updateProgress.mockReset();
  });

  it('GET returns stored progress', async () => {
    getProgressService.mockResolvedValue({ progressPct: 42, lastPosition: { page: 3 } });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ progressPct: 42, lastPosition: { page: 3 } });
    expect(getProgressService).toHaveBeenCalledWith(mockCtx, ['admin'], ID, 'user-1');
  });

  it('GET falls back to zero progress when none stored', async () => {
    getProgressService.mockResolvedValue(null);
    const res = await callGet();
    expect(await res.json()).toEqual({ progressPct: 0, lastPosition: null });
  });

  it('POST updates progress and returns ok', async () => {
    updateProgress.mockResolvedValue(undefined);
    const res = await callPost({ progressPct: 50, lastPosition: { page: 2 } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(updateProgress).toHaveBeenCalledWith(mockCtx, ['admin'], ID, 'user-1', 50, { page: 2 });
  });

  it('POST rejects out-of-range pct (400)', async () => {
    const res = await callPost({ progressPct: 150 });
    expect(res.status).toBe(400);
    expect(updateProgress).not.toHaveBeenCalled();
  });

  it('POST rejects invalid JSON with 400', async () => {
    const { POST } = await import('./route');
    const req = new NextRequest(`http://localhost/api/library/${ID}/progress`, {
      method: 'POST', body: '{bad', headers: { 'content-type': 'application/json' },
    });
    expect((await POST(req, { params })).status).toBe(400);
  });
});
