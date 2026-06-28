// Tests for the parse-doc worker job.
//
// BullMQ Worker, Redis, Prisma, the WS hub, the logger, and storage are mocked.
// pdf-parse / mammoth are loaded via `createRequire` (CJS) inside the job, which
// vitest module mocks cannot intercept — so we stub them through Node's
// `Module._load` instead. We capture the Worker handler (mocked bullmq) and
// invoke it directly with a fake `job`.
import { createRequire } from 'node:module';
import { describe, expect, it, vi, beforeEach } from 'vitest';

// ── Stub the CJS parsers at the Module loader level (createRequire path). ──
const nodeRequire = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
const NodeModule = nodeRequire('node:module');
// eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-explicit-any
const originalLoad = (NodeModule as any)._load;
const pdfParse = vi.fn();
const mammothExtract = vi.fn();
// eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-explicit-any
(NodeModule as any)._load = function (request: string, ...rest: any[]): unknown {
  if (request === 'pdf-parse') return (buf: Buffer) => pdfParse(buf);
  if (request === 'mammoth') return { extractRawText: mammothExtract };
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access
  return originalLoad.call(this, request, ...rest);
};

// ─── Mocks (hoisted) ─────────────────────────────────────────────────────────
vi.mock('../redis', () => ({ redis: {} }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const hubEmit = vi.fn();
vi.mock('../ws/hub', () => ({ hub: { emit: hubEmit } }));

vi.mock('../storage', () => ({
  getFile: vi.fn().mockResolvedValue({
    // eslint-disable-next-line @typescript-eslint/require-await
    async *[Symbol.asyncIterator]() {
      yield Buffer.from('%PDF-fake');
    },
  }),
}));

const dmsUpdate = vi.fn().mockResolvedValue({});
vi.mock('../prisma', () => ({ prisma: { dms: { update: dmsUpdate } } }));

// Capture the BullMQ Worker handler.
type WorkerHandler = (job: unknown) => Promise<unknown>;
const workers: Array<{ queueName: string; handler: WorkerHandler }> = [];
vi.mock('bullmq', () => ({
  Worker: vi.fn((queueName: string, handler: WorkerHandler) => {
    workers.push({ queueName, handler });
    return { on: vi.fn() };
  }),
}));

const jobData = {
  documentId: 'doc-1',
  filePath: 'dms/doc-1.pdf',
  fileName: 'doc-1.pdf',
  fileMime: 'application/pdf',
  userId: 'user-1',
};
const fakeJob = (overrides: Record<string, unknown> = {}) => ({
  id: 'job-1',
  data: { ...jobData, ...overrides },
  updateProgress: vi.fn().mockResolvedValue(undefined),
});

async function getHandler(): Promise<WorkerHandler> {
  await import('./parse-doc.job');
  const w = workers.find((x) => x.queueName === 'parse-doc');
  if (!w) throw new Error('parse-doc worker not registered');
  return w.handler;
}

describe('parse-doc worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    pdfParse.mockResolvedValue({ text: '  extracted text  ' });
    mammothExtract.mockResolvedValue({ value: 'docx text' });
    dmsUpdate.mockResolvedValue({});
  });

  it('extracts PDF text, marks the dms row DONE, and emits job:done', async () => {
    const handler = await getHandler();
    await handler(fakeJob());

    const lastUpdate = dmsUpdate.mock.calls.at(-1)![0] as { data: { parseStatus: string; parsedText: string } };
    expect(lastUpdate.data.parseStatus).toBe('DONE');
    expect(lastUpdate.data.parsedText).toBe('extracted text'); // trimmed
    expect(hubEmit).toHaveBeenCalledWith(
      'user:user-1',
      'job:done',
      expect.objectContaining({ queue: 'parse-doc', result: expect.objectContaining({ documentId: 'doc-1' }) }),
    );
  });

  it('marks dms FAILED + notifies and rethrows on an unsupported mime', async () => {
    const handler = await getHandler();
    await expect(handler(fakeJob({ fileMime: 'image/png', filePath: 'dms/doc-1.png' }))).rejects.toThrow(
      /unsupported_mime/,
    );

    const lastUpdate = dmsUpdate.mock.calls.at(-1)![0] as { data: { parseStatus: string } };
    expect(lastUpdate.data.parseStatus).toBe('FAILED');
    expect(hubEmit).toHaveBeenCalledWith(
      'user:user-1',
      'notification:new',
      expect.objectContaining({ level: 'error' }),
    );
  });

  it('marks dms FAILED + rethrows when the parser itself throws', async () => {
    pdfParse.mockRejectedValue(new Error('corrupt pdf'));
    const handler = await getHandler();
    await expect(handler(fakeJob())).rejects.toThrow('corrupt pdf');
    const lastUpdate = dmsUpdate.mock.calls.at(-1)![0] as { data: { parseStatus: string } };
    expect(lastUpdate.data.parseStatus).toBe('FAILED');
  });
});
