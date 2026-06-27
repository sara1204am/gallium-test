import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { z } from 'zod';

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

const run = vi.fn();
vi.mock('@/server/services/translations/ai/capabilities', () => ({
  AI_CAPABILITIES: new Map([
    ['suggest', { input: z.object({ keyId: z.string() }).strict(), output: z.unknown(), run: (...a: unknown[]) => run(...a) }],
    ['needs-key', { input: z.object({ keyId: z.string() }).strict(), output: z.unknown(), run: (...a: unknown[]) => run(...a) }],
  ]),
  AI_KEY_REQUIRED_CAPABILITIES: new Set(['needs-key']),
}));

const checkAiConfigured = vi.fn();
vi.mock('../_guard', () => ({ checkAiConfigured: (...a: unknown[]) => checkAiConfigured(...a) }));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/translations/ai/sync', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('POST /api/translations/ai/sync', () => {
  beforeEach(() => {
    run.mockReset();
    checkAiConfigured.mockReset().mockReturnValue(null);
  });

  it('runs a registered capability with the validated payload (200)', async () => {
    run.mockResolvedValue({ translation: 'hola' });
    const res = await callPost({ capability: 'suggest', payload: { keyId: 'k1' } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ translation: 'hola' });
    expect(run).toHaveBeenCalledWith(mockCtx, { keyId: 'k1' });
  });

  it('rejects an envelope with extra fields (.strict) with 400', async () => {
    const res = await callPost({ capability: 'suggest', payload: {}, extra: 1 });
    expect(res.status).toBe(400);
    expect(run).not.toHaveBeenCalled();
  });

  it('returns 400 for an unknown capability', async () => {
    const res = await callPost({ capability: 'nope' });
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe('unknown_capability');
  });

  it('returns 400 when the capability payload fails its schema', async () => {
    const res = await callPost({ capability: 'suggest', payload: { keyId: 123 } });
    expect(res.status).toBe(400);
    expect(run).not.toHaveBeenCalled();
  });

  it('short-circuits with the 503 guard for key-requiring capabilities', async () => {
    checkAiConfigured.mockReturnValue(
      Response.json({ error: { code: 'ai_not_configured' } }, { status: 503 }),
    );
    const res = await callPost({ capability: 'needs-key', payload: { keyId: 'k1' } });
    expect(res.status).toBe(503);
    expect(run).not.toHaveBeenCalled();
  });
});
