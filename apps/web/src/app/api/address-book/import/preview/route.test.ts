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
  return { requireAuth, withAuth };
});

const enforce = vi.fn();
vi.mock('@/server/auth/acl', () => ({ enforce: (...a: unknown[]) => enforce(...a) }));

const parseContactFile = vi.fn();
const detectFileFormat = vi.fn();
vi.mock('@/server/services/data-import-parser.service', () => ({
  parseContactFile: (...a: unknown[]) => parseContactFile(...a),
  detectFileFormat: (...a: unknown[]) => detectFileFormat(...a),
}));

async function callPost(form: FormData): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/address-book/import/preview', {
    method: 'POST', body: form,
  });
  return POST(req, { params: Promise.resolve({}) });
}

function fileForm(format?: string): FormData {
  const fd = new FormData();
  fd.set('file', new File(['a,b\n1,2'], 'contacts.csv', { type: 'text/csv' }));
  if (format) fd.set('format', format);
  return fd;
}

describe('POST /api/address-book/import/preview', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    parseContactFile.mockReset().mockResolvedValue({ rows: [{ firstName: 'Ada' }], headers: ['firstName'] });
    detectFileFormat.mockReset().mockReturnValue('csv');
  });

  it('parses the file and returns the preview (200)', async () => {
    const res = await callPost(fileForm('csv'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ rows: [{ firstName: 'Ada' }], headers: ['firstName'] });
    expect(parseContactFile).toHaveBeenCalledWith(expect.any(Buffer), 'csv', 'utf-8');
  });

  it('falls back to detectFileFormat when no format is given', async () => {
    detectFileFormat.mockReturnValue('xlsx');
    await callPost(fileForm());
    expect(detectFileFormat).toHaveBeenCalledWith('contacts.csv');
    expect(parseContactFile).toHaveBeenCalledWith(expect.any(Buffer), 'xlsx', 'utf-8');
  });

  it('denies without data_import write (403)', async () => {
    enforce.mockResolvedValue(false);
    expect((await callPost(fileForm('csv'))).status).toBe(403);
    expect(parseContactFile).not.toHaveBeenCalled();
  });

  it('rejects a missing file with 400', async () => {
    const res = await callPost(new FormData());
    expect(res.status).toBe(400);
    expect(parseContactFile).not.toHaveBeenCalled();
  });
});
