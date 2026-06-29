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

vi.mock('@/server/auth/acl', () => ({ enforce: vi.fn().mockResolvedValue(true) }));

const storagePut = vi.fn();
vi.mock('@/server/storage', () => ({ storage: { put: (...a: unknown[]) => storagePut(...a) } }));

const createWorkbenchFormService = vi.fn();
vi.mock('@/server/services/form-engine/authoring.service', () => ({
  createWorkbenchFormService: (...a: unknown[]) => createWorkbenchFormService(...a),
}));

const enqueueAnalyze = vi.fn();
vi.mock('@/server/services/form-engine/ingest.service', () => ({
  enqueueAnalyze: (...a: unknown[]) => enqueueAnalyze(...a),
}));

// Magic-byte sniff: default to undefined (no reliable signature → header allow-list).
const fileTypeFromBuffer = vi.fn();
vi.mock('file-type', () => ({ fileTypeFromBuffer: (...a: unknown[]) => fileTypeFromBuffer(...a) }));

async function callPost(form: FormData | null, contentType?: string): Promise<Response> {
  const { POST } = await import('./route');
  const req = form
    ? new NextRequest('http://localhost/api/form-engine/files', { method: 'POST', body: form })
    : new NextRequest('http://localhost/api/form-engine/files', {
        method: 'POST',
        body: 'not-multipart',
        headers: { 'content-type': contentType ?? 'application/json' },
      });
  return POST(req, { params: Promise.resolve({}) });
}

function pdfForm(bytes = [1, 2, 3]): FormData {
  const fd = new FormData();
  fd.append('file', new File([new Uint8Array(bytes)], 'doc.pdf', { type: 'application/pdf' }));
  return fd;
}

describe('POST /api/form-engine/files', () => {
  beforeEach(() => {
    storagePut.mockReset().mockResolvedValue({ etag: 'etag-1' });
    createWorkbenchFormService.mockReset().mockResolvedValue({ id: 'wf-1', title: 'doc.pdf' });
    enqueueAnalyze.mockReset().mockResolvedValue(undefined);
    fileTypeFromBuffer.mockReset().mockResolvedValue(undefined);
  });

  it('uploads, creates a workbench form, enqueues analyze, and returns 201', async () => {
    const res = await callPost(pdfForm());
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body).toMatchObject({ name: 'doc.pdf', mime: 'application/pdf', etag: 'etag-1', workbenchForm: { id: 'wf-1' } });
    expect(storagePut).toHaveBeenCalled();
    expect(createWorkbenchFormService).toHaveBeenCalledWith(
      mockCtx,
      expect.objectContaining({ fileName: 'doc.pdf', fileType: 'application/pdf', status: 'uploaded' }),
    );
    expect(enqueueAnalyze).toHaveBeenCalledWith(mockCtx, 'wf-1');
  });

  it('rejects a non-multipart request with 400 (multipart_required)', async () => {
    const res = await callPost(null, 'application/json');
    expect(res.status).toBe(400);
    expect(storagePut).not.toHaveBeenCalled();
  });

  it('rejects a missing file field with 400', async () => {
    const fd = new FormData();
    fd.append('notfile', 'x');
    const res = await callPost(fd);
    expect(res.status).toBe(400);
    expect(storagePut).not.toHaveBeenCalled();
  });

  it('rejects an unsupported MIME type with 400', async () => {
    const fd = new FormData();
    fd.append('file', new File(['x'], 'evil.exe', { type: 'application/x-msdownload' }));
    const res = await callPost(fd);
    expect(res.status).toBe(400);
    expect(storagePut).not.toHaveBeenCalled();
  });

  it('rejects a magic-byte mismatch with 400 (sniffed type not allowed)', async () => {
    fileTypeFromBuffer.mockResolvedValue({ mime: 'application/x-msdownload', ext: 'exe' });
    const res = await callPost(pdfForm());
    expect(res.status).toBe(400);
    expect(storagePut).not.toHaveBeenCalled();
  });

  it('still returns 201 when analyze enqueue fails (best-effort)', async () => {
    enqueueAnalyze.mockRejectedValue(new Error('queue down'));
    const res = await callPost(pdfForm());
    expect(res.status).toBe(201);
    expect(createWorkbenchFormService).toHaveBeenCalled();
    expect(mockLogger.error).toHaveBeenCalled();
  });
});
