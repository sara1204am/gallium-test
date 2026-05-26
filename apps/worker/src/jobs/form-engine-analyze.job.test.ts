// Tests for the form-engine-analyze worker job (P-FE-1, Phase 8b).
//
// The BullMQ Worker, Redis, Prisma, MinIO storage, the AI client, and the
// CJS doc-parsers (pdf-parse / mammoth / sharp) are all mocked so the test runs
// with no external dependencies. We capture the Worker handler (mocked bullmq)
// and invoke it directly with a fake `job`.
import { describe, expect, it, vi, beforeEach } from 'vitest';

// ─── Mocks (hoisted) ─────────────────────────────────────────────────────────

vi.mock('../redis', () => ({ redis: {} }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const hubEmit = vi.fn();
vi.mock('../ws/hub', () => ({ hub: { emit: hubEmit } }));

vi.mock('../env', () => ({ env: { AI_MODEL: 'test-model', AI_KEY: 'test-key' } }));

vi.mock('../storage', () => ({
  getFile: vi.fn().mockResolvedValue({
    // eslint-disable-next-line @typescript-eslint/require-await
    async *[Symbol.asyncIterator]() {
      yield Buffer.from('Name:\nDate of birth:\nGender: M / F');
    },
  }),
}));

const wbUpdate = vi.fn().mockResolvedValue({});
const promptLogCreate = vi.fn().mockResolvedValue({});
vi.mock('../prisma', () => ({
  prisma: {
    fe_workbench_form: { update: wbUpdate },
    ai_prompt_log: { create: promptLogCreate },
  },
}));

// AI client — buildAiClient() returns an object with chat.completions.create.
const aiCreate = vi.fn();
vi.mock('../ai/openai-client', () => ({
  buildAiClient: vi.fn(() => ({ chat: { completions: { create: aiCreate } } })),
}));

// CJS doc-parsers (resolved via createRequire in the job).
vi.mock('pdf-parse', () => ({
  default: vi.fn().mockResolvedValue({ text: 'Name:\nDate of birth:\nGender: M / F' }),
}));
vi.mock('mammoth', () => ({
  extractRawText: vi.fn().mockResolvedValue({ value: 'Name:\nDate of birth:' }),
}));
vi.mock('sharp', () => ({
  default: vi.fn(() => ({
    png: vi.fn().mockReturnThis(),
    toBuffer: vi.fn().mockResolvedValue(Buffer.from('fake-png')),
  })),
}));

// Capture the BullMQ Worker handler.
const workers: Array<{ queueName: string; handler: WorkerHandler }> = [];
type WorkerHandler = (job: unknown) => Promise<unknown>;
vi.mock('bullmq', () => ({
  Worker: vi.fn((queueName: string, handler: WorkerHandler) => {
    workers.push({ queueName, handler });
    return { on: vi.fn() };
  }),
  Queue: vi.fn(() => ({ add: vi.fn() })),
}));

// ─── Test data ───────────────────────────────────────────────────────────────

const validOutput = {
  fields: [
    { type: 'title', text: 'Personal', style: 'section' },
    { type: 'text', key: 'full_name', label: 'Name', required: true },
    { type: 'datetime', key: 'date_of_birth', label: 'Date of birth', showTime: false },
  ],
  detectedLanguage: 'en',
  detectedType: 'registration',
  confidence: 0.9,
};

// Use an image mime: extraction goes through `sharp` (an ESM default import in
// the job, mockable by vitest) rather than pdf-parse / mammoth, which the job
// loads via createRequire (CJS) and vitest module mocks cannot intercept.
const jobData = {
  fileKey: 'form-engine/uploads/test-form.png',
  fileName: 'test-form.png',
  fileMime: 'image/png',
  workbenchFormId: 'wb-001',
  projectLanguages: ['en', 'fr'],
  defaultLanguage: 'en',
  userId: 'user-001',
};

function fakeJob() {
  return { id: 'job-1', data: jobData, updateProgress: vi.fn().mockResolvedValue(undefined) };
}

async function getHandler(): Promise<WorkerHandler> {
  await import('./form-engine-analyze.job');
  const w = workers.find((x) => x.queueName === 'form-engine-analyze');
  if (!w) throw new Error('analyze worker not registered');
  return w.handler;
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('form-engine-analyze worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    wbUpdate.mockResolvedValue({});
    promptLogCreate.mockResolvedValue({});
  });

  it('registers a Worker for the form-engine-analyze queue', async () => {
    await getHandler();
    expect(workers.some((w) => w.queueName === 'form-engine-analyze')).toBe(true);
  });

  it('persists the schema and emits :done on a valid AI response', async () => {
    aiCreate.mockResolvedValueOnce({
      choices: [{ message: { content: JSON.stringify(validOutput) } }],
      usage: { prompt_tokens: 1000, completion_tokens: 500 },
    });
    const handler = await getHandler();
    const result = (await handler(fakeJob())) as { fieldCount: number; detectedLanguage: string };

    // fieldCount excludes the section sentinel → 2 leaf fields.
    expect(result.fieldCount).toBe(2);
    expect(result.detectedLanguage).toBe('en');

    // Final persist sets status 'ready' + detected metadata.
    const finalUpdate = wbUpdate.mock.calls.at(-1)?.[0] as {
      data: { status: string; detectedType: string; fieldCount: number };
    };
    expect(finalUpdate.data.status).toBe('ready');
    expect(finalUpdate.data.detectedType).toBe('registration');
    expect(finalUpdate.data.fieldCount).toBe(2);

    // Spend logged + :done emitted.
    expect(promptLogCreate).toHaveBeenCalledOnce();
    expect(hubEmit).toHaveBeenCalledWith(
      'user:user-001',
      'form-engine:analyze:done',
      expect.objectContaining({ workbenchFormId: 'wb-001', status: 'ready' }),
    );
  });

  it('resets status to uploaded + emits :error when the AI call fails', async () => {
    aiCreate.mockRejectedValueOnce(new Error('boom'));
    const handler = await getHandler();

    await expect(handler(fakeJob())).rejects.toThrow('boom');

    const finalUpdate = wbUpdate.mock.calls.at(-1)?.[0] as { data: { status: string; analyzeError: string } };
    expect(finalUpdate.data.status).toBe('uploaded');
    expect(finalUpdate.data.analyzeError).toBe('boom');
    expect(hubEmit).toHaveBeenCalledWith(
      'user:user-001',
      'form-engine:analyze:error',
      expect.objectContaining({ workbenchFormId: 'wb-001' }),
    );
  });

  it('rejects + records an error when the AI output fails schema validation', async () => {
    aiCreate.mockResolvedValueOnce({
      choices: [{ message: { content: JSON.stringify({ fields: [], detectedLanguage: 'en' }) } }],
      usage: { prompt_tokens: 10, completion_tokens: 5 },
    });
    const handler = await getHandler();

    await expect(handler(fakeJob())).rejects.toThrow(/schema_validation_failed/);
    const finalUpdate = wbUpdate.mock.calls.at(-1)?.[0] as { data: { status: string; analyzeError: string } };
    expect(finalUpdate.data.status).toBe('uploaded');
    expect(finalUpdate.data.analyzeError).toMatch(/schema_validation_failed/);
  });
});
