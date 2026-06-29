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

const apply = vi.fn();
vi.mock('@/server/services/translations/import.service', () => ({
  ImportService: vi.fn().mockImplementation(() => ({ apply })),
}));

const validBody = {
  files: [{ lang: 'en', json: { mod: { key: 'Hi' } } }],
  apply: { newKeys: true, modified: false },
};

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/translations/import/confirm', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('POST /api/translations/import/confirm', () => {
  beforeEach(() => {
    apply.mockReset();
  });

  it('persists the import and returns the result (200)', async () => {
    apply.mockResolvedValue({ created: 1, updated: 0 });
    const res = await callPost(validBody);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ created: 1, updated: 0 });
    expect(apply).toHaveBeenCalledWith(expect.objectContaining({ apply: { newKeys: true, modified: false } }));
  });

  it('rejects a missing apply map with 400', async () => {
    const res = await callPost({ files: validBody.files });
    expect(res.status).toBe(400);
    expect(apply).not.toHaveBeenCalled();
  });

  it('rejects an empty files array with 400', async () => {
    const res = await callPost({ files: [], apply: { newKeys: true, modified: true } });
    expect(res.status).toBe(400);
    expect(apply).not.toHaveBeenCalled();
  });
});
