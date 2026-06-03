import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('./libreoffice', () => ({ convertDocxToPdf: vi.fn() }));
vi.mock('../storage', () => ({ getFile: vi.fn(), putFile: vi.fn() }));
vi.mock('../prisma', () => ({ prisma: { reportDocumentImport: { update: vi.fn().mockResolvedValue({}) } } }));
vi.mock('../ws/hub', () => ({ hub: { emit: vi.fn() } }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('../redis', () => ({ redis: {} }));

import { convertDocxToPdf } from './libreoffice';
import { getFile, putFile } from '../storage';
import { prisma } from '../prisma';
import { hub } from '../ws/hub';
import { processDocxImport } from './report-docx-import.processor';
import { Readable } from 'node:stream';

function job() {
  return { id: 'job-1', data: { importId: 'imp-1', sourceKey: 'imports/imp-1/source.docx', userId: 'u1' }, updateProgress: vi.fn() } as never;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getFile).mockResolvedValue(Readable.from([Buffer.from('docx')]));
  vi.mocked(convertDocxToPdf).mockResolvedValue(Buffer.from('%PDF-1.4'));
  vi.mocked(putFile).mockResolvedValue(undefined);
});

describe('processDocxImport', () => {
  it('downloads, converts, uploads the PDF, marks converted, and emits job:done', async () => {
    await processDocxImport(job());
    expect(getFile).toHaveBeenCalledWith('imports/imp-1/source.docx');
    expect(convertDocxToPdf).toHaveBeenCalled();
    expect(putFile).toHaveBeenCalledWith('imports/imp-1/converted.pdf', expect.any(Buffer), 'application/pdf');
    const upd = vi.mocked(prisma.reportDocumentImport.update).mock.calls[0]![0];
    expect(upd.data).toMatchObject({ status: 'converted', pdfKey: 'imports/imp-1/converted.pdf' });
    expect(hub.emit).toHaveBeenCalledWith('user:u1', 'job:done', expect.objectContaining({ jobId: 'job-1', result: { importId: 'imp-1' } }));
  });

  it('marks failed + emits job:error + rethrows on conversion failure', async () => {
    vi.mocked(convertDocxToPdf).mockRejectedValue(new Error('soffice boom'));
    await expect(processDocxImport(job())).rejects.toThrow();
    expect(prisma.reportDocumentImport.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'failed' }) }));
    expect(hub.emit).toHaveBeenCalledWith('user:u1', 'job:error', expect.objectContaining({ jobId: 'job-1' }));
  });
});
