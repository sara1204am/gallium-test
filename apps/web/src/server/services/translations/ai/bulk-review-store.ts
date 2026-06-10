/**
 * Bulk review batch store (Redis).
 *
 * Used by:
 *   - `generate-translations` worker job — writes the batch when done.
 *   - `bulk-review/[batchId]` GET — reads pending results.
 *   - `bulk-review/[batchId]` POST — applies approved rows in one transaction.
 *   - `check-tone` worker job — writes the latest tone result under the tone
 *     cache prefix; the `check-tone/[lang]` GET reads it for the dialog.
 *
 * Key scheme:
 *   tm:bulk-review:{batchId}    -> JSON.stringify({ items, meta }) TTL 30min
 *   tm:tone:{lang}              -> JSON.stringify({ predominantTone, outliers }) TTL 1h
 */
import 'server-only';
import type IORedis from 'ioredis';
import type { RequestContext } from '@/server/http/context';
import { NotFoundError } from '@/server/http/errors';
import { LOW_CONFIDENCE_THRESHOLD } from './ai-thresholds';

const BULK_REVIEW_PREFIX = 'tm:bulk-review:';
const TONE_CACHE_PREFIX = 'tm:tone:';

export const BULK_REVIEW_TTL_SEC = 30 * 60;
export const TONE_CACHE_TTL_SEC = 60 * 60;

export interface BulkReviewItem {
  /** Stable id `${keyId}:${lang}`. */
  id: string;
  keyId: string;
  keyPath: string;
  lang: string;
  value: string;
  confidence: number;
  notes: string;
  model: string;
}

export interface BulkReviewBatch {
  batchId: string;
  createdAt: string;
  createdBy: string;
  items: BulkReviewItem[];
}

export interface TonePayload {
  lang: string;
  predominantTone: string;
  outliers: Array<{ keyPath: string; detectedTone: string; suggestion: string }>;
  ranAt: string;
}

export async function saveBatch(redis: IORedis, payload: BulkReviewBatch): Promise<void> {
  await redis.set(
    BULK_REVIEW_PREFIX + payload.batchId,
    JSON.stringify(payload),
    'EX',
    BULK_REVIEW_TTL_SEC,
  );
}

export async function getBatch(redis: IORedis, batchId: string): Promise<BulkReviewBatch | null> {
  const raw = await redis.get(BULK_REVIEW_PREFIX + batchId);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as BulkReviewBatch;
  } catch {
    return null;
  }
}

export async function deleteBatch(redis: IORedis, batchId: string): Promise<void> {
  await redis.del(BULK_REVIEW_PREFIX + batchId);
}

/** Apply a subset of a batch to the DB as DRAFTs + AI_GENERATED history. */
export async function applyBatch(
  ctx: RequestContext,
  batchId: string,
  approvedIds: string[],
): Promise<{ applied: number; skipped: number }> {
  const batch = await getBatch(ctx.redis, batchId);
  if (!batch) throw new NotFoundError('batch_not_found');
  const approvedSet = new Set(approvedIds);
  const approved = batch.items.filter((it) => approvedSet.has(it.id));
  if (approved.length === 0) return { applied: 0, skipped: batch.items.length };

  const langs = await ctx.prisma.translation_language.findMany();
  const langByCode = new Map(langs.map((l) => [l.code, l]));
  const userId = ctx.user?.id ?? 'system';

  let applied = 0;
  await ctx.prisma.$transaction(async (tx) => {
    for (const item of approved) {
      const lang = langByCode.get(item.lang);
      if (!lang) continue;
      const prior = await tx.translation_value.findUnique({
        where: { keyId_languageId: { keyId: item.keyId, languageId: lang.id } },
      });
      await tx.translation_value.upsert({
        where: { keyId_languageId: { keyId: item.keyId, languageId: lang.id } },
        create: {
          keyId: item.keyId,
          languageId: lang.id,
          value: item.value,
          status: 'DRAFT',
          isAiGenerated: true,
          aiConfidence: item.confidence,
          aiModel: item.model,
          needsReview: item.confidence < LOW_CONFIDENCE_THRESHOLD,
        },
        update: {
          value: item.value,
          status: 'DRAFT',
          isAiGenerated: true,
          aiConfidence: item.confidence,
          aiModel: item.model,
          needsReview: item.confidence < LOW_CONFIDENCE_THRESHOLD,
        },
      });
      await tx.translation_change.create({
        data: {
          keyId: item.keyId,
          languageId: lang.id,
          previousValue: prior?.value ?? null,
          newValue: item.value,
          changedBy: userId,
          changeType: 'AI_GENERATED',
          metadata: {
            source: 'ai_bulk_review',
            batchId,
            confidence: item.confidence,
            model: item.model,
            notes: item.notes,
          },
        },
      });
      applied += 1;
    }
  });
  // Remove the batch from Redis once applied — review is one-shot.
  await deleteBatch(ctx.redis, batchId);
  return { applied, skipped: batch.items.length - applied };
}

// ─── Tone cache ─────────────────────────────────────────────────────────────

export async function saveToneCache(redis: IORedis, payload: TonePayload): Promise<void> {
  await redis.set(
    TONE_CACHE_PREFIX + payload.lang,
    JSON.stringify(payload),
    'EX',
    TONE_CACHE_TTL_SEC,
  );
}

export async function getToneCache(redis: IORedis, lang: string): Promise<TonePayload | null> {
  const raw = await redis.get(TONE_CACHE_PREFIX + lang);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as TonePayload;
  } catch {
    return null;
  }
}
