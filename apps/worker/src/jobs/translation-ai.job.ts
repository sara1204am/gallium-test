/**
 * Translation Manager — worker consumer (Phase 2).
 *
 * Single BullMQ Worker bound to the `translation-ai` queue. Dispatches by
 * `job.data.kind`. Phase 2 only ships `post-publish-sync`; future phases add
 * generate / detect-shared / etc. on the same queue.
 *
 * post-publish-sync flow:
 *   1. Read `translation_version` row + `snapshotData`
 *      (`{ [lang]: { [keyPath]: value } }`).
 *   2. Reconstruct nested JSON via `unflattenKeys` and write one
 *      `apps/web/messages/<lang>.json` per locale.
 *   3. Update `syncStatus` (PENDING → IN_PROGRESS → COMPLETED).
 *   4. On failure, set FAILED + write `syncError` + insert a
 *      `translation_notification SYNC_FAILED` row.
 *
 * Idempotent: re-running on a COMPLETED version is a safe overwrite.
 *
 * Producer:    apps/web/src/server/queues/translation-ai.queue.ts
 */
import { Worker, type Job } from 'bullmq';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { logger } from '../logger';

const __filename = fileURLToPath(import.meta.url);
// apps/worker/src/jobs/translation-ai.job.ts → 4 levels up → apps/ → web/messages.
// /<repo>/apps/worker/src/jobs → /<repo>/apps → join('web/messages').
const MESSAGES_DIR = join(dirname(__filename), '..', '..', '..', 'web', 'messages');

type PostPublishSyncData = { kind: 'post-publish-sync'; versionId: string };
type TranslationAiJobData = PostPublishSyncData;

// ─── unflatten (mirrors apps/web/src/lib/utils/unflatten-keys.ts) ───────────
type NestedMessages = { [key: string]: string | NestedMessages | string[] };

function maybeParseArray(value: string): string | string[] {
  if (value.length === 0 || value[0] !== '[') return value;
  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed) && parsed.every((item) => typeof item === 'string')) {
      return parsed as string[];
    }
    return value;
  } catch {
    return value;
  }
}

function unflattenKeys(flat: Record<string, string>): NestedMessages {
  const out: NestedMessages = {};
  for (const [keyPath, value] of Object.entries(flat)) {
    const parts = keyPath.split('.');
    let cursor: NestedMessages = out;
    for (let i = 0; i < parts.length - 1; i += 1) {
      const segment = parts[i] as string;
      const next = cursor[segment];
      if (!next || typeof next === 'string' || Array.isArray(next)) {
        const created: NestedMessages = {};
        cursor[segment] = created;
        cursor = created;
      } else {
        cursor = next;
      }
    }
    const leaf = parts[parts.length - 1] as string;
    cursor[leaf] = maybeParseArray(value);
  }
  return out;
}

// ─── post-publish-sync handler ──────────────────────────────────────────────

async function handlePostPublishSync(data: PostPublishSyncData): Promise<void> {
  const version = await prisma.translation_version.findUnique({
    where: { id: data.versionId },
  });
  if (!version) {
    logger.warn({ versionId: data.versionId }, 'translation-ai: version not found');
    return;
  }
  await prisma.translation_version.update({
    where: { id: version.id },
    data: { syncStatus: 'IN_PROGRESS', syncError: null },
  });
  try {
    const snapshot = version.snapshotData as Record<string, Record<string, string>>;
    await mkdir(MESSAGES_DIR, { recursive: true });
    for (const [lang, flat] of Object.entries(snapshot)) {
      const nested = unflattenKeys(flat);
      const path = join(MESSAGES_DIR, `${lang}.json`);
      await writeFile(path, JSON.stringify(nested, null, 2), 'utf-8');
    }
    await prisma.translation_version.update({
      where: { id: version.id },
      data: { syncStatus: 'COMPLETED', syncError: null },
    });
    logger.info(
      { versionId: version.id, langs: Object.keys(snapshot) },
      'translation-ai: post-publish-sync completed',
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await prisma.translation_version.update({
      where: { id: version.id },
      data: { syncStatus: 'FAILED', syncError: message },
    });
    await prisma.translation_notification.create({
      data: {
        type: 'SYNC_FAILED',
        message: `Post-publish sync failed for v${version.versionNumber}: ${message}`,
        isRead: false,
        metadata: { versionId: version.id },
      },
    });
    throw err;
  }
}

// ─── Worker ─────────────────────────────────────────────────────────────────

export const translationAiWorker = new Worker<TranslationAiJobData>(
  'translation-ai',
  async (job: Job<TranslationAiJobData>) => {
    logger.info({ jobId: job.id, kind: job.data.kind }, 'translation-ai job started');
    switch (job.data.kind) {
      case 'post-publish-sync':
        await handlePostPublishSync(job.data);
        return;
      default: {
        const _exhaustive: never = job.data.kind;
        throw new Error(`translation-ai: unknown job kind ${String(_exhaustive)}`);
      }
    }
  },
  {
    connection: redis,
    concurrency: 2,
  },
);

translationAiWorker.on('failed', (job, err) => {
  logger.error({ jobId: job?.id, err }, 'translation-ai job failed');
});

translationAiWorker.on('ready', () => {
  logger.info('translation-ai worker ready');
});
