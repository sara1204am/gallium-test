/**
 * Versions service — Phase 2.
 *
 * Workflow:
 *  - `publish()` takes a snapshot of every non-empty value, writes a
 *    `translation_version` row, promotes all DRAFTs to PUBLISHED, records a
 *    PUBLISH `translation_change`, emits a VERSION_PUBLISHED notification,
 *    and enqueues `post-publish-sync` for the worker (writes messages/*.json).
 *  - `restore()` copies the version's snapshot back to DRAFT rows (so editors
 *    can review before re-publishing) and records a RESTORE change.
 *  - `diffSummary()` powers the publish dialog — counts + sample rows
 *    comparing draft state vs. the latest PUBLISHED snapshot.
 */
import type IORedis from 'ioredis';
import type { RequestContext } from '@/server/http/context';
import { BadRequestError, NotFoundError } from '@/server/http/errors';
import * as versionsRepo from '@/server/repositories/translations/versions.repo';
import * as valuesRepo from '@/server/repositories/translations/values.repo';
import * as historyRepo from '@/server/repositories/translations/history.repo';
import * as notificationsRepo from '@/server/repositories/translations/notifications.repo';
import { enqueuePostPublishSync } from '@/server/queues/translation-ai.queue';
import { buildFlatSnapshot } from './export.service';

export interface PublishInput {
  label?: string | null;
}

export interface DiffSample {
  keyPath: string;
  lang: string;
  before: string | null;
  after: string;
}

export interface DiffSummary {
  newKeys: number;
  modifiedKeys: number;
  deletedKeys: number;
  samples: DiffSample[];
}

export interface ListedVersion {
  id: string;
  versionNumber: number;
  label: string | null;
  status: 'DRAFT' | 'PUBLISHED';
  publishedAt: Date | null;
  publishedBy: string | null;
  keyCount: number;
  syncStatus: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'FAILED';
  syncError: string | null;
  createdAt: Date;
}

export class VersionsService {
  constructor(private ctx: RequestContext) {}

  async listVersions(): Promise<ListedVersion[]> {
    const rows = await versionsRepo.list(this.ctx.prisma);
    return rows.map((r) => ({
      id: r.id,
      versionNumber: r.versionNumber,
      label: r.label,
      status: r.status,
      publishedAt: r.publishedAt,
      publishedBy: r.publishedBy,
      keyCount: snapshotKeyCount(r.snapshotData),
      syncStatus: r.syncStatus,
      syncError: r.syncError,
      createdAt: r.createdAt,
    }));
  }

  /**
   * Highest published version number (0 if none). Available to any
   * authenticated user so the app-wide "new translations" prompt + the
   * browser catalog cache can detect a new publish.
   */
  async latestPublishedVersion(): Promise<number> {
    return versionsRepo.latestPublishedVersionNumber(this.ctx.prisma);
  }

  async getById(id: string) {
    const row = await versionsRepo.getById(this.ctx.prisma, id);
    if (!row) throw new NotFoundError('version_not_found');
    return row;
  }

  /**
   * Build the diff summary used by the publish dialog. Compares the future
   * state (after promoting DRAFTs) against the latest PUBLISHED snapshot.
   */
  async diffSummary(): Promise<DiffSummary> {
    const [draftSnap, current] = await Promise.all([
      buildFlatSnapshot(this.ctx.prisma, 'draft'),
      versionsRepo.getCurrentPublished(this.ctx.prisma),
    ]);
    const prevSnap = (current?.snapshotData ?? {}) as Record<string, Record<string, string>>;

    const newKeys = new Set<string>();
    const modifiedKeys = new Set<string>();
    const deletedKeys = new Set<string>();
    const samples: DiffSample[] = [];

    const allLangs = new Set<string>([...Object.keys(draftSnap), ...Object.keys(prevSnap)]);
    for (const lang of allLangs) {
      const draft = draftSnap[lang] ?? {};
      const prev = prevSnap[lang] ?? {};
      // New + modified
      for (const [keyPath, value] of Object.entries(draft)) {
        const before = prev[keyPath];
        if (before === undefined) {
          newKeys.add(keyPath);
          if (samples.length < 30) samples.push({ keyPath, lang, before: null, after: value });
        } else if (before !== value) {
          modifiedKeys.add(keyPath);
          if (samples.length < 30) samples.push({ keyPath, lang, before, after: value });
        }
      }
      // Deleted (in prev but not draft)
      for (const keyPath of Object.keys(prev)) {
        if (draft[keyPath] === undefined) deletedKeys.add(keyPath);
      }
    }
    return {
      newKeys: newKeys.size,
      modifiedKeys: modifiedKeys.size,
      deletedKeys: deletedKeys.size,
      samples,
    };
  }

  async publish(input: PublishInput) {
    const userId = this.ctx.user?.id ?? 'system';
    const draftCount = await valuesRepo.countDrafts(this.ctx.prisma);
    if (draftCount === 0) throw new BadRequestError('no_drafts_to_publish');

    // Compute the diff BEFORE we promote drafts so the version row records it.
    const diff = await this.diffSummary();
    const snapshot = await buildFlatSnapshot(this.ctx.prisma, 'draft');

    const version = await this.ctx.prisma.$transaction(async (tx) => {
      const created = await versionsRepo.create(tx, {
        label: input.label ?? null,
        status: 'PUBLISHED',
        publishedAt: new Date(),
        publishedBy: userId,
        snapshotData: snapshot,
        diffSummary: {
          newKeys: diff.newKeys,
          modifiedKeys: diff.modifiedKeys,
          deletedKeys: diff.deletedKeys,
        },
        syncStatus: 'PENDING',
      });
      await valuesRepo.promoteAllDraftsToPublished(tx);
      // Single PUBLISH row at the version level — per-key rows would explode.
      // The history page filters changeType=PUBLISH to show only these.
      // PUBLISH is a global event: keyId is null (translation_change.keyId is
      // nullable so this row does not point at an arbitrary first key).
      await tx.translation_change.create({
        data: {
          keyId: null,
          languageId: null,
          previousValue: null,
          newValue: `v${created.versionNumber}`,
          changedBy: userId,
          changeType: 'PUBLISH',
          versionId: created.id,
          metadata: {
            label: input.label ?? null,
            newKeys: diff.newKeys,
            modifiedKeys: diff.modifiedKeys,
            deletedKeys: diff.deletedKeys,
          },
        },
      });
      await notificationsRepo.create(tx, {
        type: 'VERSION_PUBLISHED',
        message: `Version v${created.versionNumber}${input.label ? ` (${input.label})` : ''} published`,
        metadata: { versionId: created.id, versionNumber: created.versionNumber },
      });
      return created;
    });

    // Invalidate the `/api/i18n` Redis cache so the next page load picks up
    // the freshly published values. Cache keys are
    // `tm:published:<lang>:<module>` per route.ts. We use a non-blocking SCAN
    // cursor + pipelined deletes instead of the O(n) blocking `KEYS` command,
    // which can stall Redis on large keyspaces. Fire-and-forget — a stale
    // cache is at most 5 minutes old.
    try {
      await scanDelete(this.ctx.redis, 'tm:published:*');
    } catch (err) {
      this.ctx.logger.error(
        { err, versionId: version.id },
        'tm:published cache invalidation failed',
      );
    }

    // Enqueue post-publish sync (idempotent). Fire-and-forget — if Redis is
    // down we still want the version row to exist; the user can retry sync.
    try {
      await enqueuePostPublishSync({ versionId: version.id });
    } catch (err) {
      this.ctx.logger.error({ err, versionId: version.id }, 'enqueue post-publish-sync failed');
    }

    return version;
  }

  async restore(id: string) {
    const version = await versionsRepo.getById(this.ctx.prisma, id);
    if (!version) throw new NotFoundError('version_not_found');
    const userId = this.ctx.user?.id ?? 'system';
    const snapshot = version.snapshotData as Record<string, Record<string, string>>;
    const langs = await this.ctx.prisma.translation_language.findMany();
    const langByCode = new Map(langs.map((l) => [l.code, l]));

    return this.ctx.prisma.$transaction(async (tx) => {
      for (const [code, flat] of Object.entries(snapshot)) {
        const lang = langByCode.get(code);
        if (!lang) continue;
        for (const [keyPath, value] of Object.entries(flat)) {
          const key = await tx.translation_key.findUnique({ where: { keyPath } });
          if (!key) continue; // Snapshot may reference deleted keys.
          await valuesRepo.upsert(tx, key.id, lang.id, { value, status: 'DRAFT' });
        }
      }
      // RESTORE is a global event: keyId is null so the row exists even when
      // the snapshot references only deleted keys (or the DB has no keys yet).
      await historyRepo.create(tx, {
        keyId: null,
        languageId: null,
        previousValue: null,
        newValue: `v${version.versionNumber}`,
        changedBy: userId,
        changeType: 'RESTORE',
        versionId: version.id,
      });
      return version;
    });
  }

  async retrySync(id: string) {
    const version = await versionsRepo.getById(this.ctx.prisma, id);
    if (!version) throw new NotFoundError('version_not_found');
    await versionsRepo.updateSyncStatus(this.ctx.prisma, id, 'PENDING', null);
    await enqueuePostPublishSync({ versionId: id });
    return { ok: true };
  }
}

/**
 * Non-blocking cache invalidation: walks the keyspace with SCAN (cursor-based,
 * O(1) per call) and deletes matching keys in pipelined batches. Unlike `KEYS`,
 * SCAN never blocks Redis on large keyspaces.
 */
async function scanDelete(redis: IORedis, pattern: string): Promise<void> {
  let cursor = '0';
  do {
    const [next, keys] = await redis.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
    cursor = next;
    if (keys.length > 0) {
      const pipeline = redis.pipeline();
      for (const key of keys) pipeline.del(key);
      await pipeline.exec();
    }
  } while (cursor !== '0');
}

function snapshotKeyCount(snap: unknown): number {
  if (!snap || typeof snap !== 'object') return 0;
  const langMap = snap as Record<string, Record<string, string>>;
  const keys = new Set<string>();
  for (const flat of Object.values(langMap)) {
    if (flat && typeof flat === 'object') {
      for (const k of Object.keys(flat)) keys.add(k);
    }
  }
  return keys.size;
}
