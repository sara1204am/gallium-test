import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { RecognizedSpec } from '@ga10/shared';

vi.mock('@/server/services/report-import.service', () => ({
  recognizeImageToSpec: vi.fn(),
  recognizePdfToSpec: vi.fn(),
}));
vi.mock('@/server/queues/report-docx-import.queue', () => ({ reportDocxImportQueue: { add: vi.fn().mockResolvedValue({ id: 'job-9' }) } }));
vi.mock('@/server/storage', () => ({ storage: { put: vi.fn().mockResolvedValue({ key: 'k', etag: 'e' }) } }));
vi.mock('@/server/scan', () => ({ scanner: { scanBuffer: vi.fn().mockResolvedValue({ status: 'CLEAN' }) } }));
vi.mock('@/server/http/rate-limit', () => ({ consumeRateLimit: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@/server/redis', () => ({ redis: {} }));
vi.mock('@/server/http/with-auth', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const withAuth = (handler: any) => async (req: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError } = await import('@/server/http/errors');
    try {
      return await handler({ req, ctx: {}, claims: { sub: 'u1', roles: [] }, params: {} });
    } catch (e) {
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { withAuth };
});

import * as svc from '@/server/services/report-import.service';
import { scanner } from '@/server/scan';
import { handleImportDocument } from './route';

const spec: RecognizedSpec = {
  pages: [{ size: 'A4', orientation: 'portrait', blocks: [] }],
  palette: { primary: '#000', secondary: '#666', background: '#fff' },
  fontFamily: 'sans-serif',
  detectedVariables: [],
};

// 1x1 transparent PNG (valid magic bytes).
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

function makeReq(file: { bytes: Buffer; type: string } | null): Request {
  const fd = new FormData();
  if (file) fd.set('file', new File([new Uint8Array(file.bytes)], 'r.png', { type: file.type }));
  return new Request('http://localhost/api/reports/ai/import-document', { method: 'POST', body: fd });
}

const ctx = { user: { id: 'u1' }, logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() }, prisma: { reportDocumentImport: { create: vi.fn().mockResolvedValue({ id: 'imp-9' }), update: vi.fn().mockResolvedValue({}) } } } as never;
const claims = { sub: 'u1' } as never;

describe('POST import-document', () => {
  beforeEach(() => {
    vi.mocked(svc.recognizeImageToSpec).mockReset();
    vi.mocked(svc.recognizePdfToSpec).mockReset();
    vi.mocked(scanner.scanBuffer).mockReset().mockResolvedValue({ status: 'CLEAN' });
  });

  it('returns the spec for a valid PNG', async () => {
    vi.mocked(svc.recognizeImageToSpec).mockResolvedValue({ spec, previewImage: 'PV', previewMimeType: 'image/png' } as never);
    const res = await handleImportDocument({ req: makeReq({ bytes: PNG, type: 'image/png' }), ctx, claims });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ spec: { fontFamily: 'sans-serif' }, previewImage: 'PV' });
    expect(svc.recognizeImageToSpec).toHaveBeenCalledWith(expect.anything(), expect.any(String), 'image/png');
  });

  it('rejects an infected file with 422 before recognition runs', async () => {
    vi.mocked(scanner.scanBuffer).mockResolvedValue({ status: 'INFECTED', signature: 'Eicar-Test-Signature' });
    const res = await handleImportDocument({ req: makeReq({ bytes: PNG, type: 'image/png' }), ctx, claims });
    expect(res.status).toBe(422);
    expect((await res.json()).error.code).toBe('file_infected');
    expect(svc.recognizeImageToSpec).not.toHaveBeenCalled();
  });

  it('rejects an unknown file type regardless of claimed MIME', async () => {
    // A buffer whose magic bytes are not recognised as image or PDF → 400.
    const garbage = Buffer.from('GARBAGE_NOT_A_REAL_FORMAT_XXXX', 'utf8');
    const res = await handleImportDocument({ req: makeReq({ bytes: garbage, type: 'image/png' }), ctx, claims });
    expect(res.status).toBe(400);
  });

  it('returns 400 when no file is present', async () => {
    const res = await handleImportDocument({ req: makeReq(null), ctx, claims });
    expect(res.status).toBe(400);
  });

  it('routes a real PDF to recognizePdfToSpec', async () => {
    const { PDFDocument } = await import('pdf-lib');
    const d = await PDFDocument.create();
    d.addPage([595, 842]);
    const pdf = Buffer.from(await d.save());
    vi.mocked(svc.recognizePdfToSpec).mockResolvedValue({ spec, previewImage: 'PV', previewMimeType: 'image/png' } as never);
    const res = await handleImportDocument({ req: makeReq({ bytes: pdf, type: 'application/pdf' }), ctx, claims });
    expect(res.status).toBe(200);
    expect((await res.json()).previewImage).toBe('PV');
    expect(svc.recognizePdfToSpec).toHaveBeenCalledWith(expect.anything(), expect.any(Buffer));
  });

  it('rejects DOCX with 415 docx_unsupported (LibreOffice-free worker, temporarily off)', async () => {
    const { Document, Packer, Paragraph, TextRun } = await import('docx');
    const d = new Document({ sections: [{ children: [new Paragraph({ children: [new TextRun('x')] })] }] });
    const docx = await Packer.toBuffer(d);
    const fd = new FormData();
    fd.set('file', new File([new Uint8Array(docx)], 'r.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
    const req = new Request('http://localhost/x', { method: 'POST', body: fd });
    const res = await handleImportDocument({ req, ctx, claims });
    expect(res.status).toBe(415);
    expect((await res.json()).error.code).toBe('docx_unsupported');
    // Neither stored nor enqueued — rejected synchronously.
    expect(svc.recognizeImageToSpec).not.toHaveBeenCalled();
    expect(svc.recognizePdfToSpec).not.toHaveBeenCalled();
  });
});
