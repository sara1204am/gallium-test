// Tests for the embed-dms-chunk worker job.
//
// BullMQ Worker, Redis, Prisma, the logger, storage, the embedding service, and
// the (ESM-default) doc parsers pdf-parse / mammoth / tesseract.js are mocked.
// We capture the Worker handler (mocked bullmq) and invoke it directly.
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../redis', () => ({ redis: {} }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const getFile = vi.fn();
vi.mock('../storage', () => ({ getFile: (...a: unknown[]) => getFile(...a) }));

const embedBatch = vi.fn();
const chunkText = vi.fn();
vi.mock('../ai/embedding', () => ({
  embed: vi.fn(),
  embedBatch: (...a: unknown[]) => embedBatch(...a),
  fmtVector: (v: number[]) => `[${v.join(',')}]`,
  chunkText: (...a: unknown[]) => chunkText(...a),
}));

const executeRaw = vi.fn();
vi.mock('../prisma', () => ({ prisma: { $executeRaw: (...a: unknown[]) => executeRaw(...a) } }));

const pdfParse = vi.fn();
vi.mock('pdf-parse', () => ({ default: (buf: Buffer) => pdfParse(buf) }));
vi.mock('mammoth', () => ({ default: { extractRawText: vi.fn() }, extractRawText: vi.fn() }));
vi.mock('tesseract.js', () => ({ default: { recognize: vi.fn() } }));

type WorkerHandler = (job: unknown) => Promise<unknown>;
const workers: Array<{ queueName: string; handler: WorkerHandler }> = [];
vi.mock('bullmq', () => ({
  Worker: vi.fn((queueName: string, handler: WorkerHandler) => {
    workers.push({ queueName, handler });
    return { on: vi.fn() };
  }),
  UnrecoverableError: class UnrecoverableError extends Error {},
}));

const okStream = () => ({
  // eslint-disable-next-line @typescript-eslint/require-await
  async *[Symbol.asyncIterator]() {
    yield Buffer.from('%PDF-fake');
  },
});

const fakeJob = (overrides: Record<string, unknown> = {}) => ({
  id: 'job-1',
  data: {
    documentId: 'doc-1',
    filePath: 'dms/doc-1.pdf',
    fileName: 'doc-1.pdf',
    fileMime: 'application/pdf',
    ...overrides,
  },
  updateProgress: vi.fn().mockResolvedValue(undefined),
});

async function getHandler(): Promise<WorkerHandler> {
  await import('./embed-dms-chunk.job');
  const w = workers.find((x) => x.queueName === 'embed-dms-chunk');
  if (!w) throw new Error('embed-dms-chunk worker not registered');
  return w.handler;
}

describe('embed-dms-chunk worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getFile.mockResolvedValue(okStream());
    pdfParse.mockResolvedValue({ text: 'some long extracted text' });
    chunkText.mockReturnValue(['chunk a', 'chunk b']);
    embedBatch.mockResolvedValue([[0.1], [0.2]]);
    executeRaw.mockResolvedValue(1);
  });

  it('extracts PDF text, chunks, batch-embeds, and upserts each chunk', async () => {
    const handler = await getHandler();
    await handler(fakeJob());

    expect(pdfParse).toHaveBeenCalledOnce();
    expect(embedBatch).toHaveBeenCalledWith(['chunk a', 'chunk b']);
    // One upsert per chunk.
    expect(executeRaw).toHaveBeenCalledTimes(2);
  });

  it('returns early without embedding when extraction yields no chunks', async () => {
    chunkText.mockReturnValue([]);
    const handler = await getHandler();
    await handler(fakeJob());

    expect(embedBatch).not.toHaveBeenCalled();
    expect(executeRaw).not.toHaveBeenCalled();
  });

  it('throws UnrecoverableError when the file is missing in storage', async () => {
    getFile.mockRejectedValue(Object.assign(new Error('gone'), { name: 'NoSuchKey' }));
    const handler = await getHandler();

    await expect(handler(fakeJob())).rejects.toThrow(/File not found in storage/);
    expect(embedBatch).not.toHaveBeenCalled();
  });
});
