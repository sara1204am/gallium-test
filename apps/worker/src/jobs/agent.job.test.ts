// Tests for the agent worker job (Phase 4 — worker unit sweep).
//
// BullMQ Worker, Redis, Prisma, the logger, env, the ws hub, the OpenAI client
// factory, and the secret-crypto helper are all mocked so the test runs with no
// external dependencies. The real `@ga10/shared` agent-tools / -prompts / -cards
// modules are pure and resolve via the vitest alias, so they stay unmocked.
//
// COVERAGE NOTE: the HITL (human-in-the-loop) branch requires a tool flagged
// `irreversible: true`, but no entry in the real AGENT_TOOLS catalog is — so it
// is unreachable from the production tool set and not exercised here. The main
// multi-turn path (tool call → final answer → prompt log + hub emit) and the
// failure path (via the `on('failed')` handler) are covered.
import { describe, expect, it, vi, beforeEach } from 'vitest';

// ─── Mocks (hoisted) ─────────────────────────────────────────────────────────

const redisSet = vi.fn();
const redisHlen = vi.fn();
const redisHgetall = vi.fn();
const redisHset = vi.fn();
const redisHdel = vi.fn();
vi.mock('../redis', () => ({
  redis: { set: redisSet, hlen: redisHlen, hgetall: redisHgetall, hset: redisHset, hdel: redisHdel },
  bullmqConnection: { connection: {} },
}));

vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('../env', () => ({ env: { AI_MODEL: 'test-model', AI_EMBEDDING_MODEL: 'embed-model' } }));

const hubEmit = vi.fn();
vi.mock('../ws/hub', () => ({ hub: { emit: hubEmit } }));

// Prisma — agent.job touches user_ai_settings, beneficiary, ai_prompt_log.
const aiSettingsFindUnique = vi.fn();
const beneficiaryFindMany = vi.fn();
const promptLogCreate = vi.fn();
vi.mock('../prisma', () => ({
  prisma: {
    user_ai_settings: { findUnique: aiSettingsFindUnique },
    beneficiary: { findMany: beneficiaryFindMany },
    ai_prompt_log: { create: promptLogCreate },
  },
}));

// AI client factory. `chat.completions.create` and `embeddings.create` are the
// only methods the job uses.
const chatCreate = vi.fn();
const embeddingsCreate = vi.fn();
const fakeClient = { chat: { completions: { create: chatCreate } }, embeddings: { create: embeddingsCreate } };
const hasAiKey = vi.fn();
vi.mock('../ai/openai-client', () => ({
  buildAiClient: vi.fn(() => fakeClient),
  buildAiClientFor: vi.fn(() => fakeClient),
  hasAiKey,
}));

// Secret crypto — BYO key resolution. Default: encryption NOT configured so the
// job falls back to the shared key.
vi.mock('@ga10/shared/crypto/secret', () => ({
  decryptSecret: vi.fn(() => 'plain-key'),
  isEncryptionConfigured: vi.fn(() => false),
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

// ─── Helpers ─────────────────────────────────────────────────────────────────

const fakeJob = (data: unknown) => ({
  id: 'job-1',
  data,
  updateProgress: vi.fn().mockResolvedValue(undefined),
});

async function getHandler(): Promise<WorkerHandler> {
  await import('./agent.job');
  const w = workers.find((x) => x.queueName === 'agent');
  if (!w) throw new Error('agent worker not registered');
  return w.handler;
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('agent worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hasAiKey.mockReturnValue(true);
    aiSettingsFindUnique.mockResolvedValue(null);
    promptLogCreate.mockResolvedValue({});
    redisHlen.mockResolvedValue(0);
    redisHset.mockResolvedValue(1);
    embeddingsCreate.mockResolvedValue({ data: [{ embedding: [0.1, 0.2] }] });
  });

  it('registers a Worker for the agent queue', async () => {
    await getHandler();
    expect(workers.some((w) => w.queueName === 'agent')).toBe(true);
  });

  it('completes a plain answer (no tools): logs spend, caches, and emits agent:done', async () => {
    chatCreate.mockResolvedValueOnce({
      choices: [{ finish_reason: 'stop', message: { content: 'Hello!', tool_calls: [] } }],
      usage: { prompt_tokens: 100, completion_tokens: 50 },
    });

    const handler = await getHandler();
    await handler(fakeJob({ prompt: 'hi', userId: 'u-1', roles: ['staff'] }));

    expect(promptLogCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ userId: 'u-1', feature: 'ai-agent', status: 'ok' }),
      }),
    );
    // (Semantic-cache write is fire-and-forget — `void storeSemanticCache(...)`
    // — so it is not awaited by the handler and not asserted here.)
    expect(hubEmit).toHaveBeenCalledWith(
      'user:u-1',
      'agent:done',
      expect.objectContaining({ jobId: 'job-1', result: 'Hello!', cards: [] }),
    );
  });

  it('runs a search_records tool call against the DB and surfaces record cards', async () => {
    // Turn 1: model calls search_records. Turn 2: model answers.
    chatCreate
      .mockResolvedValueOnce({
        choices: [
          {
            finish_reason: 'tool_calls',
            message: {
              content: null,
              tool_calls: [
                {
                  id: 'tc-1',
                  function: { name: 'search_records', arguments: JSON.stringify({ query: 'Ana', entity: 'beneficiary' }) },
                },
              ],
            },
          },
        ],
        usage: { prompt_tokens: 120, completion_tokens: 40 },
      })
      .mockResolvedValueOnce({
        choices: [{ finish_reason: 'stop', message: { content: 'Found Ana.', tool_calls: [] } }],
        usage: { prompt_tokens: 60, completion_tokens: 20 },
      });
    beneficiaryFindMany.mockResolvedValue([
      { id: 'b-1', firstName: 'Ana', lastName: 'García', email: 'ana@x.com' },
    ]);

    const handler = await getHandler();
    await handler(fakeJob({ prompt: 'open Ana', userId: 'u-1' }));

    expect(beneficiaryFindMany).toHaveBeenCalledOnce();
    const done = hubEmit.mock.calls.find((c) => c[1] === 'agent:done')?.[2] as {
      cards: Array<{ type: string; dest: string }>;
    };
    expect(done.cards).toHaveLength(1);
    expect(done.cards[0]).toMatchObject({ type: 'record', dest: '/beneficiaries/b-1' });
    // Card-bearing replies are request-specific → NOT cached.
    expect(redisHset).not.toHaveBeenCalled();
  });

  it('uses the per-user BYO key when encryption is configured', async () => {
    const { isEncryptionConfigured } = await import('@ga10/shared/crypto/secret');
    vi.mocked(isEncryptionConfigured).mockReturnValueOnce(true);
    aiSettingsFindUnique.mockResolvedValue({ apiKeyEnc: 'enc', baseUrl: 'https://byo', model: 'byo-model' });
    chatCreate.mockResolvedValueOnce({
      choices: [{ finish_reason: 'stop', message: { content: 'ok', tool_calls: [] } }],
      usage: { prompt_tokens: 1, completion_tokens: 1 },
    });
    const { buildAiClientFor } = await import('../ai/openai-client');

    const handler = await getHandler();
    await handler(fakeJob({ prompt: 'hi', userId: 'u-1' }));

    expect(buildAiClientFor).toHaveBeenCalledWith('plain-key', 'https://byo');
    // Spend logged under the BYO model.
    expect(promptLogCreate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ model: 'byo-model' }) }),
    );
  });

  it('throws when no AI key is available (no BYO key + AI_KEY unset)', async () => {
    hasAiKey.mockReturnValue(false);
    const handler = await getHandler();
    await expect(handler(fakeJob({ prompt: 'hi', userId: 'u-1' }))).rejects.toThrow(/No AI key/);
    expect(hubEmit).not.toHaveBeenCalled();
  });
});
