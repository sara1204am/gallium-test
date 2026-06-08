// Tests for the form-engine-translate worker job (P-FE-2, Phase 8b).
//
// BullMQ Worker, Redis, Prisma, hub, and the AI client are mocked. We capture
// the Worker handler and invoke it directly with a fake `job`.
import { describe, expect, it, vi, beforeEach } from 'vitest';

// ─── Mocks (hoisted) ─────────────────────────────────────────────────────────

vi.mock('../redis', () => ({ redis: {} }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const hubEmit = vi.fn();
vi.mock('../ws/hub', () => ({ hub: { emit: hubEmit } }));

vi.mock('../env', () => ({ env: { AI_MODEL: 'test-model', AI_KEY: 'test-key' } }));

const wbFindUnique = vi.fn();
const wbUpdate = vi.fn().mockResolvedValue({});
const promptLogCreate = vi.fn().mockResolvedValue({});
vi.mock('../prisma', () => ({
  prisma: {
    fe_workbench_form: { findUnique: wbFindUnique, update: wbUpdate },
    ai_prompt_log: { create: promptLogCreate },
  },
}));

const aiCreate = vi.fn();
vi.mock('../ai/openai-client', () => ({
  buildAiClient: vi.fn(() => ({ chat: { completions: { create: aiCreate } } })),
}));

type WorkerHandler = (job: unknown) => Promise<unknown>;
const workers: Array<{ queueName: string; handler: WorkerHandler }> = [];
vi.mock('bullmq', () => ({
  Worker: vi.fn((queueName: string, handler: WorkerHandler) => {
    workers.push({ queueName, handler });
    return { on: vi.fn() };
  }),
  Queue: vi.fn(() => ({ add: vi.fn() })),
}));

// ─── Test data ───────────────────────────────────────────────────────────────

const schema = [
  { type: 'title', text: 'Personal', style: 'section' },
  { type: 'text', key: 'full_name', label: 'Name' },
  {
    type: 'radio',
    key: 'gender',
    label: 'Gender',
    options: [
      { value: 'male', label: 'Male' },
      { value: 'female', label: 'Female' },
    ],
  },
];

const jobData = {
  workbenchFormId: 'wb-001',
  targetLanguages: ['fr', 'es'],
  sourceLanguage: 'en',
  formContext: 'Registration form',
  userId: 'user-001',
};

function fakeJob() {
  return { id: 'job-2', data: jobData, updateProgress: vi.fn().mockResolvedValue(undefined) };
}

async function getHandler(): Promise<WorkerHandler> {
  await import('./form-engine-translate.job');
  const w = workers.find((x) => x.queueName === 'form-engine-translate');
  if (!w) throw new Error('translate worker not registered');
  return w.handler;
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('form-engine-translate worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    wbUpdate.mockResolvedValue({});
    promptLogCreate.mockResolvedValue({});
    wbFindUnique.mockResolvedValue({ schema, title: 'Registration' });
  });

  it('registers a Worker for the form-engine-translate queue', async () => {
    await getHandler();
    expect(workers.some((w) => w.queueName === 'form-engine-translate')).toBe(true);
  });

  it('translates strings and emits :done with the full translation map', async () => {
    const translations = {
      fr: { form_title: 'Inscription', field_label_full_name: 'Nom', field_label_gender: 'Genre' },
      es: { form_title: 'Registro', field_label_full_name: 'Nombre', field_label_gender: 'Género' },
    };
    aiCreate.mockResolvedValueOnce({
      choices: [{ message: { content: JSON.stringify(translations) } }],
      usage: { prompt_tokens: 500, completion_tokens: 300 },
    });
    const handler = await getHandler();
    const result = (await handler(fakeJob())) as { translatedLanguages: string[]; stringCount: number };

    expect(result.translatedLanguages.sort()).toEqual(['es', 'fr']);
    expect(result.stringCount).toBeGreaterThan(0);

    // titleI18n persisted from the form_title translations.
    const update = wbUpdate.mock.calls.at(-1)?.[0] as { data: { titleI18n: Record<string, string> } };
    expect(update.data.titleI18n).toMatchObject({ fr: 'Inscription', es: 'Registro' });

    expect(promptLogCreate).toHaveBeenCalledOnce();
    expect(hubEmit).toHaveBeenCalledWith(
      'user:user-001',
      'form-engine:translate:done',
      expect.objectContaining({ workbenchFormId: 'wb-001', translations }),
    );
  });

  it('short-circuits with :done when there are no strings to translate', async () => {
    wbFindUnique.mockResolvedValue({ schema: [], title: '' });
    const handler = await getHandler();
    const result = (await handler(fakeJob())) as { stringCount: number };

    expect(result.stringCount).toBe(0);
    expect(aiCreate).not.toHaveBeenCalled();
    expect(hubEmit).toHaveBeenCalledWith(
      'user:user-001',
      'form-engine:translate:done',
      expect.objectContaining({ stringCount: 0 }),
    );
  });

  it('emits :error when the AI output fails validation', async () => {
    aiCreate.mockResolvedValueOnce({
      choices: [{ message: { content: '{"fr": 123}' } }],
      usage: { prompt_tokens: 10, completion_tokens: 5 },
    });
    const handler = await getHandler();

    await expect(handler(fakeJob())).rejects.toThrow(/schema_validation_failed/);
    expect(hubEmit).toHaveBeenCalledWith(
      'user:user-001',
      'form-engine:translate:error',
      expect.objectContaining({ workbenchFormId: 'wb-001' }),
    );
  });
});
