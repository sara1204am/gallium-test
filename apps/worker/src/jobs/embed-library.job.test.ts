// Tests for the embed-library worker job.
//
// BullMQ Worker, Redis, Prisma, the logger, storage, the embedding/LLM helpers,
// the OpenAI client, and the CJS-ish doc parsers (pdf-parse / mammoth /
// tesseract.js — all ESM imports in this job, so vitest module mocks intercept
// them) are mocked. `@prisma/client` is mocked for the `Prisma.sql` tag. We
// capture the Worker handler (mocked bullmq) and invoke it directly.
import { describe, expect, it, vi, beforeEach } from 'vitest';

// ─── Mocks (hoisted) ─────────────────────────────────────────────────────────
vi.mock('../redis', () => ({ redis: {} }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

// `Prisma.sql` is used as a tagged template; return the joined string-ish value.
vi.mock('@prisma/client', () => ({
  Prisma: { sql: (strings: TemplateStringsArray, ...vals: unknown[]) => ({ strings, vals }) },
}));

const libFindFirst = vi.fn();
const libFindUnique = vi.fn();
const libUpdate = vi.fn().mockResolvedValue({});
const execRaw = vi.fn().mockResolvedValue(0);
vi.mock('../prisma', () => ({
  prisma: {
    library: { findFirst: libFindFirst, findUnique: libFindUnique, update: libUpdate },
    $executeRaw: (...a: unknown[]) => execRaw(...a),
  },
}));

const embed = vi.fn();
const embedBatch = vi.fn();
vi.mock('../ai/embedding', () => ({
  embed: (t: string) => embed(t),
  embedBatch: (t: string[]) => embedBatch(t),
  fmtVector: (v: number[]) => `[${v.join(',')}]`,
  chunkText: (t: string) => (t.trim() ? [t] : []),
}));

const complete = vi.fn();
vi.mock('../ai/llm', () => ({ complete: (p: unknown) => complete(p) }));

vi.mock('../storage', () => ({
  getFile: vi.fn().mockResolvedValue({
    // eslint-disable-next-line @typescript-eslint/require-await
    async *[Symbol.asyncIterator]() {
      yield Buffer.from('plain text body that is reasonably long for tagging and summary signals.');
    },
  }),
}));

const transcribe = vi.fn();
vi.mock('../ai/openai-client', () => ({
  hasAiKey: vi.fn(() => true),
  buildAiClient: vi.fn(() => ({ audio: { transcriptions: { create: transcribe } } })),
}));

vi.mock('pdf-parse', () => ({ default: vi.fn() }));
vi.mock('mammoth', () => ({ extractRawText: vi.fn() }));
vi.mock('tesseract.js', () => ({ default: { recognize: vi.fn() } }));

// Capture the BullMQ Worker handler.
type WorkerHandler = (job: unknown) => Promise<unknown>;
const workers: Array<{ queueName: string; handler: WorkerHandler }> = [];
vi.mock('bullmq', () => ({
  Worker: vi.fn((queueName: string, handler: WorkerHandler) => {
    workers.push({ queueName, handler });
    return { on: vi.fn() };
  }),
}));

const fakeJob = (data = { libraryId: 'lib-1' }) => ({
  id: 'job-1',
  data,
  updateProgress: vi.fn().mockResolvedValue(undefined),
});

async function getHandler(): Promise<WorkerHandler> {
  await import('./embed-library.job');
  const w = workers.find((x) => x.queueName === 'embed-library');
  if (!w) throw new Error('embed-library worker not registered');
  return w.handler;
}

describe('embed-library worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    embed.mockResolvedValue([0.1, 0.2]);
    embedBatch.mockResolvedValue([[0.1, 0.2]]);
    complete.mockResolvedValue('A short summary.');
    libUpdate.mockResolvedValue({});
    execRaw.mockResolvedValue(0);
    libFindUnique.mockResolvedValue({ tags: [] });
  });

  it('skips when the library item does not exist', async () => {
    libFindFirst.mockResolvedValue(null);
    const handler = await getHandler();
    await handler(fakeJob());
    expect(embed).not.toHaveBeenCalled();
    expect(execRaw).not.toHaveBeenCalled();
  });

  it('embeds a link item from name+description and writes the item vector', async () => {
    libFindFirst.mockResolvedValue({
      id: 'lib-1',
      name: 'Useful Link',
      description: 'A handy external resource about health policy and training programs.',
      type: 'link',
      fileKey: null,
      fileMime: null,
      fileName: null,
    });
    const handler = await getHandler();
    await handler(fakeJob());

    // Chunk embed + whole-item embed both ran.
    expect(embedBatch).toHaveBeenCalledOnce();
    expect(embed).toHaveBeenCalledOnce();
    // The whole-item embedding was persisted via raw SQL.
    expect(execRaw).toHaveBeenCalled();
    // Summary generated (text > 50 chars) and persisted.
    expect(complete).toHaveBeenCalled();
  });

  it('falls back to name+description when document text extraction fails', async () => {
    libFindFirst.mockResolvedValue({
      id: 'lib-1',
      name: 'Doc',
      description: 'desc that is long enough to drive a summary and some auto tags as well here.',
      type: 'document',
      fileKey: 'library/doc.bin',
      fileMime: 'application/octet-stream', // unknown → extractTextFromBuffer returns ''
      fileName: 'doc.bin',
    });
    const handler = await getHandler();
    // octet-stream extracts '' (no throw), so fullText becomes name+description.
    await handler(fakeJob());
    expect(embed).toHaveBeenCalledOnce();
  });
});
