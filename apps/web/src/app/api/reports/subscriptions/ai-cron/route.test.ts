import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'r', ip: '127.0.0.1', prisma: {}, redis: {}, user: { id: 'user-1' }, logger: mockLogger };

vi.mock('@/server/http/context', () => ({ buildContext: vi.fn(() => mockCtx), extractIp: vi.fn(() => '127.0.0.1') }));
vi.mock('@/server/http/with-auth', () => {
  const claims = { sub: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: ['o1'] };
  // biome-ignore lint/suspicious/noExplicitAny: test passthrough.
  const withAuth = (handler: any) => async (req: any, routeCtx?: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError, ValidationError } = await import('@/server/http/errors');
    const { ZodError } = await import('zod');
    try {
      const params = routeCtx?.params ? await routeCtx.params : {};
      return await handler({ req, ctx: mockCtx, claims, params });
    } catch (e) {
      if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { withAuth };
});

const consumeRateLimit = vi.fn();
vi.mock('@/server/http/rate-limit', () => ({ consumeRateLimit: (...a: unknown[]) => consumeRateLimit(...a) }));
vi.mock('@/server/redis', () => ({ redis: {} }));
const cachedComplete = vi.fn();
vi.mock('@/server/ai/reports-ai-cache', () => ({ cachedComplete: (...a: unknown[]) => cachedComplete(...a) }));
vi.mock('@/server/ai/prompts/subscription-cron', async () => {
  const { z } = await import('zod');
  return {
    systemPrompt: 'sys',
    userPrompt: () => 'user',
    outputSchema: z.object({ cron: z.string() }),
  };
});

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/reports/subscriptions/ai-cron', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('POST /api/reports/subscriptions/ai-cron', () => {
  beforeEach(() => {
    consumeRateLimit.mockReset().mockResolvedValue(undefined);
    cachedComplete.mockReset();
  });

  it('returns the parsed CRON suggestion (200)', async () => {
    cachedComplete.mockResolvedValue('```json\n{"cron":"0 9 * * 1"}\n```');
    const res = await callPost({ prompt: 'every monday at 9' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ cron: '0 9 * * 1' });
  });

  it('returns 400 when prompt is missing', async () => {
    const res = await callPost({ timezone: 'UTC' });
    expect(res.status).toBe(400);
    expect(cachedComplete).not.toHaveBeenCalled();
  });

  it('returns 500 when the AI call fails', async () => {
    cachedComplete.mockRejectedValue(new Error('boom'));
    const res = await callPost({ prompt: 'every monday' });
    expect(res.status).toBe(500);
  });
});
