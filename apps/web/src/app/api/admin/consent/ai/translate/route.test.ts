import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

// ── harness mocks (mirrors app/api/**/route.test.ts) ──────────────────────────
const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger } as unknown as RequestContext;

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

// AI capability gate + LLM call both live inside aiTranslateContent — mock it.
const aiTranslateContent = vi.fn();
vi.mock('@/server/services/consent-ai.service', () => ({
  aiTranslateContent: (...a: unknown[]) => aiTranslateContent(...a),
}));

const validBody = { content: 'Hello', sourceLang: 'en', targetLang: 'es' };

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/admin/consent/ai/translate', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('POST /api/admin/consent/ai/translate', () => {
  beforeEach(() => {
    aiTranslateContent.mockReset();
  });

  it('POST translates and returns 200 with the parsed input', async () => {
    aiTranslateContent.mockResolvedValue({ content: 'Hola' });
    const res = await callPost(validBody);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ content: 'Hola' });
    expect(aiTranslateContent).toHaveBeenCalledWith(mockCtx, validBody);
  });

  it('POST rejects an invalid body with 400', async () => {
    const res = await callPost({ content: 'Hi', sourceLang: 'e', extra: 1 });
    expect(res.status).toBe(400);
    expect(aiTranslateContent).not.toHaveBeenCalled();
  });

  it('POST maps a thrown capability-gate error to its status (403)', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    aiTranslateContent.mockRejectedValueOnce(new ForbiddenError('forbidden'));
    expect((await callPost(validBody)).status).toBe(403);
  });
});
