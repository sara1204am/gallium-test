// Tests for the translation-ai worker job (Phase 4 — worker unit sweep).
//
// The BullMQ Worker, Redis, Prisma, the logger, the ws hub, and the worker-side
// AI helper (`../ai/ai-translations`) are all mocked so the test runs with no
// external dependencies. We capture the Worker handler (mocked bullmq) and
// invoke it directly with a fake `job`, asserting side effects per `kind`.
import { describe, expect, it, vi, beforeEach } from 'vitest';

// ─── Mocks (hoisted) ─────────────────────────────────────────────────────────

const redisGet = vi.fn();
const redisSet = vi.fn();
const redisDel = vi.fn();
vi.mock('../redis', () => ({ redis: { get: redisGet, set: redisSet, del: redisDel } }));

vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const hubEmit = vi.fn();
const hubBroadcast = vi.fn();
vi.mock('../ws/hub', () => ({ hub: { emit: hubEmit, broadcast: hubBroadcast } }));

// Prisma — only the methods each handler touches.
const versionFindUnique = vi.fn();
const versionUpdate = vi.fn();
const userFindMany = vi.fn();
const notificationCreateMany = vi.fn();
const langFindFirst = vi.fn();
const langFindUnique = vi.fn();
const langFindMany = vi.fn();
const keyFindUnique = vi.fn();
const keyFindMany = vi.fn();
const valueFindMany = vi.fn();
const tmNotificationCreate = vi.fn();
const txValueFindUnique = vi.fn();
const txValueUpsert = vi.fn();
const txChangeCreate = vi.fn();

vi.mock('../prisma', () => ({
  prisma: {
    translation_version: { findUnique: versionFindUnique, update: versionUpdate },
    user: { findMany: userFindMany },
    notification: { createMany: notificationCreateMany },
    translation_language: {
      findFirst: langFindFirst,
      findUnique: langFindUnique,
      findMany: langFindMany,
    },
    translation_key: { findUnique: keyFindUnique, findMany: keyFindMany },
    translation_value: { findMany: valueFindMany },
    translation_notification: { create: tmNotificationCreate },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        translation_value: { findUnique: txValueFindUnique, upsert: txValueUpsert },
        translation_change: { create: txChangeCreate },
      }),
    ),
  },
}));

// Worker-side AI helper.
const callAi = vi.fn();
const getAppContext = vi.fn();
vi.mock('../ai/ai-translations', () => ({ callAi, getAppContext }));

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
  await import('./translation-ai.job');
  const w = workers.find((x) => x.queueName === 'translation-ai');
  if (!w) throw new Error('translation-ai worker not registered');
  return w.handler;
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('translation-ai worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getAppContext.mockResolvedValue('ctx');
    tmNotificationCreate.mockResolvedValue({});
    redisSet.mockResolvedValue('OK');
  });

  it('registers a Worker for the translation-ai queue', async () => {
    await getHandler();
    expect(workers.some((w) => w.queueName === 'translation-ai')).toBe(true);
  });

  it('post-publish-sync: marks version COMPLETED, broadcasts, and notifies staff', async () => {
    versionFindUnique.mockResolvedValue({
      id: 'v-1',
      versionNumber: 7,
      snapshotData: { en: { a: '1' }, fr: { a: '2' } },
    });
    userFindMany.mockResolvedValue([{ id: 'u-1' }, { id: 'u-2' }]);
    notificationCreateMany.mockResolvedValue({ count: 2 });

    const handler = await getHandler();
    await handler(fakeJob({ kind: 'post-publish-sync', versionId: 'v-1' }));

    expect(versionUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'v-1' },
        data: { syncStatus: 'COMPLETED', syncError: null },
      }),
    );
    expect(hubBroadcast).toHaveBeenCalledWith(
      'translations:published',
      expect.objectContaining({ versionNumber: 7, langs: ['en', 'fr'] }),
    );
    expect(notificationCreateMany).toHaveBeenCalledOnce();
    // One bell event per staff user.
    expect(hubEmit).toHaveBeenCalledTimes(2);
    expect(hubEmit).toHaveBeenCalledWith('user:u-1', 'notification:new', expect.anything());
  });

  it('post-publish-sync: returns early (no update) when the version is missing', async () => {
    versionFindUnique.mockResolvedValue(null);
    const handler = await getHandler();
    await handler(fakeJob({ kind: 'post-publish-sync', versionId: 'missing' }));
    expect(versionUpdate).not.toHaveBeenCalled();
    expect(hubBroadcast).not.toHaveBeenCalled();
  });

  it('generate-translations: stages AI items in Redis + records a notification', async () => {
    langFindFirst.mockResolvedValue({ id: 'base', code: 'en', isBase: true });
    keyFindUnique.mockResolvedValue({
      id: 'k-1',
      keyPath: 'common.save',
      description: null,
      values: [{ languageId: 'base', value: 'Save', language: { code: 'en' } }],
    });
    callAi.mockResolvedValue({
      json: { translation: 'Guardar', confidence: 0.95, notes: '' },
      model: 'test-model',
      text: '{}',
    });

    const handler = await getHandler();
    const job = fakeJob({
      kind: 'generate-translations',
      batchId: 'b-1',
      pairs: [{ keyId: 'k-1', targetLang: 'es' }],
      userId: 'u-1',
    });
    await handler(job);

    // Redis staged the single generated item under the bulk-review key.
    expect(redisSet).toHaveBeenCalledWith(
      'tm:bulk-review:b-1',
      expect.stringContaining('Guardar'),
      'EX',
      30 * 60,
    );
    expect(tmNotificationCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ type: 'AI_JOB_DONE' }),
      }),
    );
    expect(job.updateProgress).toHaveBeenCalledWith(100);
  });

  it('generate-translations: returns early when no base language is configured', async () => {
    langFindFirst.mockResolvedValue(null);
    const handler = await getHandler();
    await handler(
      fakeJob({ kind: 'generate-translations', batchId: 'b-1', pairs: [], userId: 'u-1' }),
    );
    expect(redisSet).not.toHaveBeenCalled();
    expect(tmNotificationCreate).not.toHaveBeenCalled();
  });

  it('apply-bulk-review: upserts approved values + writes a change row in a tx, then clears Redis', async () => {
    redisGet.mockResolvedValue(
      JSON.stringify({
        batchId: 'b-1',
        createdAt: 'now',
        createdBy: 'u-1',
        items: [
          {
            id: 'k-1:es',
            keyId: 'k-1',
            keyPath: 'common.save',
            lang: 'es',
            value: 'Guardar',
            confidence: 0.9,
            notes: '',
            model: 'test-model',
          },
        ],
      }),
    );
    langFindMany.mockResolvedValue([{ id: 'es-id', code: 'es' }]);
    txValueFindUnique.mockResolvedValue({ value: 'old' });
    txValueUpsert.mockResolvedValue({});
    txChangeCreate.mockResolvedValue({});

    const handler = await getHandler();
    await handler(
      fakeJob({ kind: 'apply-bulk-review', batchId: 'b-1', approvedIds: ['k-1:es'], userId: 'u-1' }),
    );

    expect(txValueUpsert).toHaveBeenCalledOnce();
    expect(txChangeCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ previousValue: 'old', newValue: 'Guardar' }),
      }),
    );
    expect(redisDel).toHaveBeenCalledWith('tm:bulk-review:b-1');
  });

  it('apply-bulk-review: no-op when the batch is gone from Redis', async () => {
    redisGet.mockResolvedValue(null);
    const handler = await getHandler();
    await handler(
      fakeJob({ kind: 'apply-bulk-review', batchId: 'b-1', approvedIds: ['x'], userId: 'u-1' }),
    );
    expect(txValueUpsert).not.toHaveBeenCalled();
    expect(redisDel).not.toHaveBeenCalled();
  });

  it('check-placeholders: records a notification with the AI-flagged issues', async () => {
    langFindFirst.mockResolvedValue({ id: 'base', code: 'en', isBase: true });
    keyFindMany.mockResolvedValue([{ keyPath: 'greeting', values: [{ value: 'Hello there' }] }]);
    callAi.mockResolvedValue({
      json: { shouldHavePlaceholder: true, suggested: 'Hello {name}', reasoning: 'personalize' },
      model: 'm',
      text: '{}',
    });

    const handler = await getHandler();
    await handler(fakeJob({ kind: 'check-placeholders', batchId: 'b-1', userId: 'u-1' }));

    const call = tmNotificationCreate.mock.calls.at(-1)?.[0] as {
      data: { metadata: { issueCount: number } };
    };
    expect(call.data.metadata.issueCount).toBe(1);
  });

  it('check-tone: caches the tone result in Redis + records a notification', async () => {
    langFindUnique.mockResolvedValue({ id: 'es-id', code: 'es' });
    valueFindMany.mockResolvedValue([{ value: 'Hola', key: { keyPath: 'hi' } }]);
    callAi.mockResolvedValue({
      json: { predominantTone: 'informal', outliers: [{ keyPath: 'x', detectedTone: 'formal', suggestion: 's' }] },
      model: 'm',
      text: '{}',
    });

    const handler = await getHandler();
    await handler(fakeJob({ kind: 'check-tone', batchId: 'b-1', lang: 'es', userId: 'u-1' }));

    expect(redisSet).toHaveBeenCalledWith(
      'tm:tone:es',
      expect.stringContaining('informal'),
      'EX',
      60 * 60,
    );
    expect(tmNotificationCreate).toHaveBeenCalledOnce();
  });

  it('throws on an unknown job kind', async () => {
    const handler = await getHandler();
    await expect(
      handler(fakeJob({ kind: 'nope' as unknown as 'check-tone' })),
    ).rejects.toThrow(/unknown job kind/);
  });
});
