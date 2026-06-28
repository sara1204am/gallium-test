// Tests for the report-docx-import worker + its processor.
//
// Storage, prisma, the WS hub, the scanner and LibreOffice are mocked. We test
// the processor's three paths (success, infected → terminal, error → throw) and
// confirm the worker registers + wires its failed handler.
import { describe, expect, it, vi, beforeEach, beforeAll } from 'vitest';
import { Readable } from 'node:stream';

const getFile = vi.fn();
const putFile = vi.fn();
vi.mock('../storage', () => ({ getFile, putFile }));

const importUpdate = vi.fn();
vi.mock('../prisma', () => ({ prisma: { reportDocumentImport: { update: importUpdate } } }));

const hubEmit = vi.fn();
vi.mock('../ws/hub', () => ({ hub: { emit: hubEmit } }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const scanBuffer = vi.fn();
vi.mock('../scan', () => ({ scanner: { scanBuffer } }));

const convertDocxToPdf = vi.fn();
vi.mock('./libreoffice', () => ({ convertDocxToPdf }));

const onFailed = vi.fn();
type WorkerHandler = (job: unknown) => Promise<unknown>;
const workers: Array<{ queueName: string; handler: WorkerHandler }> = [];
vi.mock('bullmq', () => ({
  Worker: vi.fn((queueName: string, handler: WorkerHandler) => {
    workers.push({ queueName, handler });
    return { on: onFailed };
  }),
}));
vi.mock('../redis', () => ({ redis: {} }));

type ProcMod = typeof import('./report-docx-import.processor');
let processDocxImport: ProcMod['processDocxImport'];

beforeAll(async () => {
  ({ processDocxImport } = await import('./report-docx-import.processor'));
});

const jobData = { importId: 'imp-1', sourceKey: 'imports/imp-1/src.docx', userId: 'u1' };
const fakeJob = () => ({ id: 'job-1', data: jobData, updateProgress: vi.fn().mockResolvedValue(undefined) });

describe('processDocxImport', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getFile.mockResolvedValue(Readable.from([Buffer.from('DOCX-BYTES')]));
    putFile.mockResolvedValue(undefined);
    importUpdate.mockResolvedValue({});
    scanBuffer.mockResolvedValue({ status: 'CLEAN' });
    convertDocxToPdf.mockResolvedValue(Buffer.from('%PDF'));
  });

  it('converts a clean DOCX, stores the PDF and emits job:done', async () => {
    await processDocxImport(fakeJob() as never);
    expect(scanBuffer).toHaveBeenCalledOnce();
    expect(convertDocxToPdf).toHaveBeenCalled();
    expect(putFile).toHaveBeenCalledWith('imports/imp-1/converted.pdf', expect.any(Buffer), 'application/pdf');
    const upd = importUpdate.mock.calls.at(-1)?.[0] as { data: { status: string; pdfKey: string } };
    expect(upd.data.status).toBe('converted');
    expect(upd.data.pdfKey).toBe('imports/imp-1/converted.pdf');
    expect(hubEmit).toHaveBeenCalledWith('user:u1', 'job:done', expect.objectContaining({ jobId: 'job-1' }));
  });

  it('rejects an infected file as a terminal verdict (no throw, no conversion)', async () => {
    scanBuffer.mockResolvedValue({ status: 'INFECTED', signature: 'Eicar' });
    await expect(processDocxImport(fakeJob() as never)).resolves.toBeUndefined();
    expect(convertDocxToPdf).not.toHaveBeenCalled();
    const upd = importUpdate.mock.calls[0]?.[0] as { data: { status: string; errorMessage: string } };
    expect(upd.data.status).toBe('failed');
    expect(upd.data.errorMessage).toBe('infected');
    expect(hubEmit).toHaveBeenCalledWith('user:u1', 'job:error', expect.objectContaining({ error: 'infected' }));
  });

  it('marks failed, emits job:error and rethrows on conversion failure', async () => {
    convertDocxToPdf.mockRejectedValue(new Error('libreoffice crashed'));
    await expect(processDocxImport(fakeJob() as never)).rejects.toThrow('libreoffice crashed');
    const upd = importUpdate.mock.calls.at(-1)?.[0] as { data: { status: string; errorMessage: string } };
    expect(upd.data.status).toBe('failed');
    expect(upd.data.errorMessage).toBe('libreoffice crashed');
    expect(hubEmit).toHaveBeenCalledWith('user:u1', 'job:error', expect.objectContaining({ error: 'conversion_failed' }));
  });
});

describe('report-docx-import worker registration', () => {
  it('registers the worker and wires a failed handler', async () => {
    await import('./report-docx-import.job');
    expect(workers.some((w) => w.queueName === 'report-docx-import')).toBe(true);
    expect(onFailed).toHaveBeenCalledWith('failed', expect.any(Function));
    // exercise the failed callback (logs, no throw)
    const cb = onFailed.mock.calls.find((c) => c[0] === 'failed')?.[1] as (j: unknown, e: unknown) => void;
    expect(() => cb({ id: 'j' }, new Error('boom'))).not.toThrow();
    expect(() => cb(undefined, new Error('boom'))).not.toThrow();
  });
});
