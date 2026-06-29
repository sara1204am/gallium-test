import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

// ── harness mocks (mirrors app/api/**/route.test.ts) ──────────────────────────
const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = {
  requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger,
  user: { id: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: [] },
} as unknown as RequestContext;

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

vi.mock('@/server/http/with-auth', () => {
  const requireAuth = vi.fn().mockResolvedValue({
    sub: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: [],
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

// AI-configured guard — return null (configured) by default. Keep the real 503
// builder so the "not configured" test can assert the actual response shape.
const checkAiConfigured = vi.fn(() => null);
vi.mock('../_guard', async (orig) => {
  const actual = await orig<typeof import('../_guard')>();
  return { ...actual, checkAiConfigured: () => checkAiConfigured() };
});

const enqueueGenerateTranslations = vi.fn();
const enqueueCheckPlaceholders = vi.fn();
const enqueueCheckTone = vi.fn();
const enqueueRunAllChecks = vi.fn();
vi.mock('@/server/queues/translation-ai.queue', () => ({
  enqueueGenerateTranslations: (...a: unknown[]) => enqueueGenerateTranslations(...a),
  enqueueCheckPlaceholders: (...a: unknown[]) => enqueueCheckPlaceholders(...a),
  enqueueCheckTone: (...a: unknown[]) => enqueueCheckTone(...a),
  enqueueRunAllChecks: (...a: unknown[]) => enqueueRunAllChecks(...a),
}));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/translations/ai/jobs', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('POST /api/translations/ai/jobs', () => {
  beforeEach(() => {
    checkAiConfigured.mockReset().mockReturnValue(null);
    enqueueGenerateTranslations.mockReset().mockResolvedValue({ id: 'job-1' });
    enqueueCheckPlaceholders.mockReset().mockResolvedValue({ id: 'job-2' });
    enqueueCheckTone.mockReset().mockResolvedValue({ id: 'job-3' });
    enqueueRunAllChecks.mockReset().mockResolvedValue({ id: 'job-4' });
  });

  it('enqueues a generate-batch and returns batchId + jobId + count', async () => {
    const res = await callPost({ kind: 'generate-batch', keyIds: ['k1', 'k2'], targetLangs: ['es'] });
    expect(res.status).toBe(200);
    const out = (await res.json()) as { jobId: string; count: number };
    expect(out.jobId).toBe('job-1');
    expect(out.count).toBe(2);
    expect(enqueueGenerateTranslations).toHaveBeenCalledWith(
      expect.objectContaining({ pairs: [{ keyId: 'k1', targetLang: 'es' }, { keyId: 'k2', targetLang: 'es' }] }),
    );
  });

  it('enqueues check-tone', async () => {
    const res = await callPost({ kind: 'check-tone', lang: 'es' });
    expect(res.status).toBe(200);
    expect(enqueueCheckTone).toHaveBeenCalledWith(expect.objectContaining({ lang: 'es' }));
  });

  it('enqueues check-placeholders', async () => {
    const res = await callPost({ kind: 'check-placeholders' });
    expect(res.status).toBe(200);
    expect(enqueueCheckPlaceholders).toHaveBeenCalled();
  });

  it('enqueues run-all-checks', async () => {
    const res = await callPost({ kind: 'run-all-checks' });
    expect(res.status).toBe(200);
    expect(enqueueRunAllChecks).toHaveBeenCalled();
  });

  it('rejects an unknown kind with 400 (envelope)', async () => {
    const res = await callPost({ kind: 'bogus' });
    expect(res.status).toBe(400);
    expect(enqueueRunAllChecks).not.toHaveBeenCalled();
  });

  it('rejects an invalid generate-batch body with 400', async () => {
    const res = await callPost({ kind: 'generate-batch', keyIds: [], targetLangs: ['es'] });
    expect(res.status).toBe(400);
    expect(enqueueGenerateTranslations).not.toHaveBeenCalled();
  });

  it('returns the guard 503 when AI is not configured (never enqueues)', async () => {
    const { aiNotConfiguredResponse } = await import('../_guard');
    checkAiConfigured.mockReturnValue(aiNotConfiguredResponse() as unknown as null);
    const res = await callPost({ kind: 'run-all-checks' });
    expect(res.status).toBe(503);
    expect(enqueueRunAllChecks).not.toHaveBeenCalled();
  });
});
