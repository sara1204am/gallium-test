// Tests for the ai-eval nightly worker job (Phase 4 — worker unit sweep).
//
// BullMQ Worker, Redis, Prisma, the logger, env, and the OpenAI client factory
// are mocked so the test runs with no external dependencies. We capture the
// Worker handler (mocked bullmq) and invoke it directly with a fake `job`. The
// job runs a fixed list of eval cases (EVAL_CASES) against the LLM and upserts
// each result into `ai_eval`.
import { describe, expect, it, vi, beforeEach } from 'vitest';

// ─── Mocks (hoisted) ─────────────────────────────────────────────────────────

vi.mock('../redis', () => ({ redis: {} }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('../env', () => ({ env: { AI_MODEL: 'test-model' } }));

const evalUpsert = vi.fn();
vi.mock('../prisma', () => ({ prisma: { ai_eval: { upsert: evalUpsert } } }));

const chatCreate = vi.fn();
const hasAiKey = vi.fn();
vi.mock('../ai/openai-client', () => ({
  buildAiClient: vi.fn(() => ({ chat: { completions: { create: chatCreate } } })),
  hasAiKey,
}));

// Capture the BullMQ Worker handler.
type WorkerHandler = (job: unknown) => Promise<unknown>;
const workers: Array<{ queueName: string; handler: WorkerHandler }> = [];
vi.mock('bullmq', () => ({
  Worker: vi.fn((queueName: string, handler: WorkerHandler) => {
    workers.push({ queueName, handler });
    return { on: vi.fn() };
  }),
}));

const fakeJob = () => ({ id: 'job-1', data: {} });

async function getHandler(): Promise<WorkerHandler> {
  await import('./ai-eval.job');
  const w = workers.find((x) => x.queueName === 'ai-eval');
  if (!w) throw new Error('ai-eval worker not registered');
  return w.handler;
}

// A response that passes every eval-case `check` regardless of surface: a JSON
// object that doubles as the explain-surface answer ("Ana"/"Mia", ≥2 sentences),
// satisfies the suggestion checks, and carries es/fr/pt translations with the
// {count} placeholder and "Gallium" preserved.
const allPassContent = JSON.stringify({
  suggestions: [{ value: 'active', confidence: 0.9 }],
  es: 'Hola {count} Gallium. Ana inactive. Frase dos.',
  fr: 'Bonjour Gallium.',
  pt: 'Olá Gallium.',
});
const explainPassContent = 'Ana Mia is active and inactive. This is the second sentence.';

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('ai-eval nightly worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hasAiKey.mockReturnValue(true);
    evalUpsert.mockResolvedValue({});
  });

  it('registers a Worker for the ai-eval queue', async () => {
    await getHandler();
    expect(workers.some((w) => w.queueName === 'ai-eval')).toBe(true);
  });

  it('skips (returns { skipped: true }) when AI_KEY is not set', async () => {
    hasAiKey.mockReturnValue(false);
    const handler = await getHandler();
    const result = await handler(fakeJob());
    expect(result).toEqual({ skipped: true });
    expect(evalUpsert).not.toHaveBeenCalled();
  });

  it('runs every eval case and upserts a result row for each', async () => {
    // Return the explain answer for explain-surface prompts (the system prompt
    // mentions "sentences"/"data analyst"), else the all-pass JSON.
    chatCreate.mockImplementation((req: { messages: Array<{ content: string }> }) => {
      const sys = req.messages[0]?.content ?? '';
      const content = sys.includes('data analyst') ? explainPassContent : allPassContent;
      return Promise.resolve({ choices: [{ message: { content } }] });
    });

    const handler = await getHandler();
    const result = (await handler(fakeJob())) as {
      passed: number;
      failed: number;
      total: number;
      rate: number;
    };

    // One LLM call + one upsert per eval case.
    expect(chatCreate).toHaveBeenCalledTimes(evalUpsert.mock.calls.length);
    expect(result.total).toBe(evalUpsert.mock.calls.length);
    expect(result.passed + result.failed).toBe(result.total);
    expect(result.passed).toBeGreaterThan(0);
    // Upsert is keyed by the stable case id.
    expect(evalUpsert.mock.calls[0]?.[0]).toMatchObject({ where: { id: expect.any(String) } });
  });

  it('records a failed result (passed:false) when a case throws', async () => {
    chatCreate.mockRejectedValue(new Error('llm boom'));
    const handler = await getHandler();
    const result = (await handler(fakeJob())) as { passed: number; failed: number; total: number };

    expect(result.passed).toBe(0);
    expect(result.failed).toBe(result.total);
    // Each upsert's create/update marks the case as not passed.
    const firstCall = evalUpsert.mock.calls[0]?.[0] as { create: { passed: boolean } };
    expect(firstCall.create.passed).toBe(false);
  });
});
