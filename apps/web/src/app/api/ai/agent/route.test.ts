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
  return { requireAuth, withAuth, assertSyncV2: vi.fn(() => null) };
});

const isCapabilityEnabled = vi.fn();
vi.mock('@/server/ai/capabilities', () => ({
  isCapabilityEnabled: (...a: unknown[]) => isCapabilityEnabled(...a),
}));

const startAgentChat = vi.fn();
vi.mock('@/server/services/ai-agent.service', () => ({
  startAgentChat: (...a: unknown[]) => startAgentChat(...a),
}));

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest('http://localhost/api/ai/agent'), { params: Promise.resolve({}) });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/ai/agent', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('GET/POST /api/ai/agent', () => {
  beforeEach(() => {
    isCapabilityEnabled.mockReset().mockResolvedValue(true);
    startAgentChat.mockReset();
  });

  it('GET probe returns ok (200) when enabled', async () => {
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
  });

  it('GET returns 403 when the capability is disabled', async () => {
    isCapabilityEnabled.mockResolvedValue(false);
    expect((await callGet()).status).toBe(403);
  });

  it('POST starts the chat and returns the result (200)', async () => {
    startAgentChat.mockResolvedValue({ jobId: 'j1', cached: false });
    const res = await callPost({ message: 'hello' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ jobId: 'j1', cached: false });
    expect(startAgentChat).toHaveBeenCalledWith(mockCtx, ['admin'], expect.objectContaining({ message: 'hello' }));
  });

  it('POST returns 403 when the capability is disabled', async () => {
    isCapabilityEnabled.mockResolvedValue(false);
    const res = await callPost({ message: 'hello' });
    expect(res.status).toBe(403);
    expect(startAgentChat).not.toHaveBeenCalled();
  });

  it('POST rejects an invalid body with 400', async () => {
    const res = await callPost({ message: '' });
    expect(res.status).toBe(400);
    expect(startAgentChat).not.toHaveBeenCalled();
  });
});
