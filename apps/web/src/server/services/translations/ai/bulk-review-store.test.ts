import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  saveBatch,
  getBatch,
  deleteBatch,
  applyBatch,
  saveToneCache,
  getToneCache,
  BULK_REVIEW_TTL_SEC,
  TONE_CACHE_TTL_SEC,
  type BulkReviewBatch,
  type TonePayload,
} from './bulk-review-store';
import { NotFoundError } from '@/server/http/errors';
import type IORedis from 'ioredis';

function makeRedis() {
  return {
    set: vi.fn().mockResolvedValue('OK'),
    get: vi.fn().mockResolvedValue(null),
    del: vi.fn().mockResolvedValue(1),
  };
}

let redis: ReturnType<typeof makeRedis>;

const batch: BulkReviewBatch = {
  batchId: 'b1',
  createdAt: '2026-01-01',
  createdBy: 'u1',
  items: [
    { id: 'k1:es', keyId: 'k1', keyPath: 'a.b', lang: 'es', value: 'Hola', confidence: 0.9, notes: '', model: 'm' },
    { id: 'k2:es', keyId: 'k2', keyPath: 'c.d', lang: 'es', value: 'Adios', confidence: 0.5, notes: '', model: 'm' },
  ],
};

beforeEach(() => {
  redis = makeRedis();
});

describe('saveBatch / getBatch / deleteBatch', () => {
  it('saves under the prefixed key with the batch TTL', async () => {
    await saveBatch(redis as unknown as IORedis, batch);
    expect(redis.set).toHaveBeenCalledWith(
      'tm:bulk-review:b1',
      JSON.stringify(batch),
      'EX',
      BULK_REVIEW_TTL_SEC,
    );
  });

  it('getBatch returns null when the key is missing', async () => {
    redis.get.mockResolvedValue(null);
    await expect(getBatch(redis as unknown as IORedis, 'b1')).resolves.toBeNull();
  });

  it('getBatch parses stored JSON', async () => {
    redis.get.mockResolvedValue(JSON.stringify(batch));
    await expect(getBatch(redis as unknown as IORedis, 'b1')).resolves.toMatchObject({ batchId: 'b1' });
  });

  it('getBatch returns null on malformed JSON', async () => {
    redis.get.mockResolvedValue('{not json');
    await expect(getBatch(redis as unknown as IORedis, 'b1')).resolves.toBeNull();
  });

  it('deleteBatch removes the prefixed key', async () => {
    await deleteBatch(redis as unknown as IORedis, 'b1');
    expect(redis.del).toHaveBeenCalledWith('tm:bulk-review:b1');
  });
});

// ── applyBatch ───────────────────────────────────────────────────────────────

function makeCtx(redisStub: ReturnType<typeof makeRedis>) {
  const tx = {
    translation_value: {
      findUnique: vi.fn().mockResolvedValue(null),
      upsert: vi.fn().mockResolvedValue({}),
    },
    translation_change: { create: vi.fn().mockResolvedValue({}) },
  };
  const prisma = {
    translation_language: {
      findMany: vi.fn().mockResolvedValue([{ id: 'lang-es', code: 'es' }]),
    },
    $transaction: vi.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(tx)),
  };
  return {
    ctx: {
      redis: redisStub as never,
      prisma: prisma as never,
      user: { id: 'u1', roles: ['admin'], email: 'e', officeIds: [] },
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never,
    } as never,
    tx,
    prisma,
  };
}

describe('applyBatch', () => {
  it('throws NotFoundError when the batch is gone', async () => {
    redis.get.mockResolvedValue(null);
    const { ctx } = makeCtx(redis);
    await expect(applyBatch(ctx, 'b1', ['k1:es'])).rejects.toBeInstanceOf(NotFoundError);
  });

  it('returns applied=0 and skips everything when no ids match', async () => {
    redis.get.mockResolvedValue(JSON.stringify(batch));
    const { ctx, prisma } = makeCtx(redis);
    const res = await applyBatch(ctx, 'b1', ['nonexistent']);
    expect(res).toEqual({ applied: 0, skipped: 2 });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    // batch is NOT deleted on the empty path.
    expect(redis.del).not.toHaveBeenCalled();
  });

  it('applies approved rows, writes history, flags low confidence, deletes the batch', async () => {
    redis.get.mockResolvedValue(JSON.stringify(batch));
    const { ctx, tx } = makeCtx(redis);
    const res = await applyBatch(ctx, 'b1', ['k1:es', 'k2:es']);
    expect(res).toEqual({ applied: 2, skipped: 0 });
    expect(tx.translation_value.upsert).toHaveBeenCalledTimes(2);
    // High confidence (0.9) → needsReview false; low (0.5) → true.
    expect(tx.translation_value.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ create: expect.objectContaining({ needsReview: false, value: 'Hola' }) }),
    );
    expect(tx.translation_value.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ create: expect.objectContaining({ needsReview: true, value: 'Adios' }) }),
    );
    expect(tx.translation_change.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ changeType: 'AI_GENERATED', newValue: 'Hola' }),
      }),
    );
    expect(redis.del).toHaveBeenCalledWith('tm:bulk-review:b1');
  });

  it('skips an item whose lang code is unknown', async () => {
    const oddBatch = { ...batch, items: [{ ...batch.items[0]!, lang: 'xx' }] };
    redis.get.mockResolvedValue(JSON.stringify(oddBatch));
    const { ctx, tx } = makeCtx(redis);
    const res = await applyBatch(ctx, 'b1', ['k1:es']);
    expect(res.applied).toBe(0);
    expect(tx.translation_value.upsert).not.toHaveBeenCalled();
  });
});

// ── tone cache ───────────────────────────────────────────────────────────────

describe('tone cache', () => {
  const tone: TonePayload = { lang: 'es', predominantTone: 'neutral', outliers: [], ranAt: '2026-01-01' };

  it('saves under the tone prefix with the tone TTL', async () => {
    await saveToneCache(redis as unknown as IORedis, tone);
    expect(redis.set).toHaveBeenCalledWith('tm:tone:es', JSON.stringify(tone), 'EX', TONE_CACHE_TTL_SEC);
  });

  it('getToneCache returns null when missing', async () => {
    redis.get.mockResolvedValue(null);
    await expect(getToneCache(redis as unknown as IORedis, 'es')).resolves.toBeNull();
  });

  it('getToneCache parses stored JSON', async () => {
    redis.get.mockResolvedValue(JSON.stringify(tone));
    await expect(getToneCache(redis as unknown as IORedis, 'es')).resolves.toMatchObject({ lang: 'es' });
  });

  it('getToneCache returns null on malformed JSON', async () => {
    redis.get.mockResolvedValue('nope{');
    await expect(getToneCache(redis as unknown as IORedis, 'es')).resolves.toBeNull();
  });
});
