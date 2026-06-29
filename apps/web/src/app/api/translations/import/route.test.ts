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

const analyze = vi.fn();
vi.mock('@/server/services/translations/import.service', () => ({
  ImportService: class {
    analyze = (...a: unknown[]) => analyze(...a);
  },
}));

async function callPostJson(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/translations/import', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}
async function callPostForm(form: FormData): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/translations/import', { method: 'POST', body: form });
  return POST(req, { params: Promise.resolve({}) });
}

describe('POST /api/translations/import', () => {
  beforeEach(() => {
    analyze.mockReset();
  });

  it('analyzes JSON-body files (200)', async () => {
    analyze.mockResolvedValue({ newKeys: 3 });
    const res = await callPostJson({ files: [{ lang: 'en', json: { a: '1' } }] });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ newKeys: 3 });
    expect(analyze).toHaveBeenCalledWith([{ lang: 'en', json: { a: '1' } }]);
  });

  it('analyzes a multipart upload, deriving lang from the filename (200)', async () => {
    analyze.mockResolvedValue({ newKeys: 1 });
    const form = new FormData();
    form.append('en.json', new File([JSON.stringify({ a: '1' })], 'en.json', { type: 'application/json' }));
    const res = await callPostForm(form);
    expect(res.status).toBe(200);
    expect(analyze).toHaveBeenCalledWith([{ lang: 'en', json: { a: '1' } }]);
  });

  it('rejects a body without a files array with 400', async () => {
    const res = await callPostJson({ nope: true });
    expect(res.status).toBe(400);
    expect(analyze).not.toHaveBeenCalled();
  });

  it('rejects an empty file set with 400', async () => {
    const res = await callPostJson({ files: [] });
    expect(res.status).toBe(400);
    expect(analyze).not.toHaveBeenCalled();
  });
});
