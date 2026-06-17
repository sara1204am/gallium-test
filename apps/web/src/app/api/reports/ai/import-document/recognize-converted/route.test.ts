import { describe, expect, it, vi, beforeEach } from 'vitest';
import { Readable } from 'node:stream';

vi.mock('@/server/services/report-import.service', () => ({ recognizePdfToSpec: vi.fn() }));
vi.mock('@/server/storage', () => ({ storage: { get: vi.fn(), delete: vi.fn().mockResolvedValue(undefined) } }));

import * as svc from '@/server/services/report-import.service';
import { storage } from '@/server/storage';
import { handleRecognizeConverted } from './route';

const spec = { pages: [{ size: 'A4', orientation: 'portrait', blocks: [] }], palette: { primary: '#000', secondary: '#666', background: '#fff' }, fontFamily: 'sans-serif', detectedVariables: [] };

function ctx(row: unknown) {
  return { user: { id: 'u1' }, prisma: { reportDocumentImport: { findFirst: vi.fn().mockResolvedValue(row), update: vi.fn().mockResolvedValue({}) } } } as never;
}
function req(body: unknown) { return new Request('http://localhost/x', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); }

beforeEach(() => { vi.clearAllMocks(); vi.mocked(storage.get).mockResolvedValue(Readable.from([Buffer.from('%PDF')])); vi.mocked(svc.recognizePdfToSpec).mockResolvedValue({ spec, previewImage: 'PV', previewMimeType: 'image/png' } as never); });

describe('POST recognize-converted', () => {
  it('runs vision on the converted PDF and returns the spec', async () => {
    const c = ctx({ id: 'imp-1', ownerId: 'u1', status: 'converted', pdfKey: 'imports/imp-1/converted.pdf', sourceKey: 'imports/imp-1/source.docx' });
    const res = await handleRecognizeConverted({ req: req({ importId: 'imp-1' }), ctx: c, claims: { sub: 'u1' } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ spec, previewImage: 'PV', previewMimeType: 'image/png' });
    expect(svc.recognizePdfToSpec).toHaveBeenCalled();
    expect(storage.delete).toHaveBeenCalledTimes(2); // source + pdf cleaned up
  });

  it('404 when the import row is missing or not owned by the user', async () => {
    const res = await handleRecognizeConverted({ req: req({ importId: 'imp-x' }), ctx: ctx(null), claims: { sub: 'u1' } });
    expect(res.status).toBe(404);
  });

  it('409 when not yet converted', async () => {
    const c = ctx({ id: 'imp-1', ownerId: 'u1', status: 'converting', pdfKey: null, sourceKey: 'imports/imp-1/source.docx' });
    const res = await handleRecognizeConverted({ req: req({ importId: 'imp-1' }), ctx: c, claims: { sub: 'u1' } });
    expect(res.status).toBe(409);
  });
});
