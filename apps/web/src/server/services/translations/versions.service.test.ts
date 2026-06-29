import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as versionsRepo from '@/server/repositories/translations/versions.repo';
import * as valuesRepo from '@/server/repositories/translations/values.repo';
import * as historyRepo from '@/server/repositories/translations/history.repo';
import * as notificationsRepo from '@/server/repositories/translations/notifications.repo';
import * as exportService from './export.service';
import { enqueuePostPublishSync } from '@/server/queues/translation-ai.queue';

vi.mock('@/server/repositories/translations/versions.repo', () => ({
  list: vi.fn(),
  latestPublishedVersionNumber: vi.fn(),
  getById: vi.fn(),
  getCurrentPublished: vi.fn(),
  create: vi.fn(),
  updateSyncStatus: vi.fn(),
}));
vi.mock('@/server/repositories/translations/values.repo', () => ({
  countDrafts: vi.fn(),
  promoteAllDraftsToPublished: vi.fn(),
  upsert: vi.fn(),
}));
vi.mock('@/server/repositories/translations/history.repo', () => ({ create: vi.fn() }));
vi.mock('@/server/repositories/translations/notifications.repo', () => ({ create: vi.fn() }));
vi.mock('./export.service', () => ({ buildFlatSnapshot: vi.fn() }));
vi.mock('@/server/queues/translation-ai.queue', () => ({ enqueuePostPublishSync: vi.fn() }));

import { VersionsService, announceCatalogChange } from './versions.service';
import { BadRequestError, NotFoundError } from '@/server/http/errors';

function makeCtx() {
  const tx = {
    translation_change: { create: vi.fn().mockResolvedValue({}) },
    translation_key: { findUnique: vi.fn() },
  };
  const prisma = {
    $transaction: vi.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(tx)),
    translation_language: { findMany: vi.fn().mockResolvedValue([]) },
  };
  const redis = {
    scan: vi.fn().mockResolvedValue(['0', []]),
    pipeline: vi.fn(() => ({ del: vi.fn(), exec: vi.fn().mockResolvedValue([]) })),
  };
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  return {
    ctx: {
      prisma: prisma as never,
      redis: redis as never,
      user: { id: 'u1', roles: ['admin'], email: 'e', officeIds: [] },
      logger: logger as never,
    } as never,
    prisma,
    tx,
    redis,
    logger,
  };
}

let h: ReturnType<typeof makeCtx>;
beforeEach(() => {
  vi.clearAllMocks();
  h = makeCtx();
});

// ── listVersions ───────────────────────────────────────────────────────────────

describe('listVersions', () => {
  it('maps rows and computes keyCount from the snapshot', async () => {
    vi.mocked(versionsRepo.list).mockResolvedValue([
      {
        id: 'v1', versionNumber: 1, label: 'first', status: 'PUBLISHED',
        publishedAt: new Date(), publishedBy: 'u1', syncStatus: 'COMPLETED', syncError: null,
        createdAt: new Date(),
        snapshotData: { en: { 'a.b': 'A', 'c.d': 'C' }, es: { 'a.b': 'A2' } },
      },
    ] as never);
    const res = await new VersionsService(h.ctx).listVersions();
    expect(res[0]).toMatchObject({ id: 'v1', versionNumber: 1, keyCount: 2, syncStatus: 'COMPLETED' });
  });

  it('keyCount is 0 for a null/non-object snapshot', async () => {
    vi.mocked(versionsRepo.list).mockResolvedValue([
      { id: 'v1', versionNumber: 1, label: null, status: 'DRAFT', publishedAt: null, publishedBy: null,
        syncStatus: 'PENDING', syncError: null, createdAt: new Date(), snapshotData: null },
    ] as never);
    const res = await new VersionsService(h.ctx).listVersions();
    expect(res[0]?.keyCount).toBe(0);
  });
});

describe('latestPublishedVersion', () => {
  it('delegates to the repo', async () => {
    vi.mocked(versionsRepo.latestPublishedVersionNumber).mockResolvedValue(7);
    await expect(new VersionsService(h.ctx).latestPublishedVersion()).resolves.toBe(7);
  });
});

describe('getById', () => {
  it('returns the row when present', async () => {
    vi.mocked(versionsRepo.getById).mockResolvedValue({ id: 'v1' } as never);
    await expect(new VersionsService(h.ctx).getById('v1')).resolves.toMatchObject({ id: 'v1' });
  });
  it('throws NotFoundError when absent', async () => {
    vi.mocked(versionsRepo.getById).mockResolvedValue(null as never);
    await expect(new VersionsService(h.ctx).getById('v1')).rejects.toMatchObject({
      constructor: NotFoundError, code: 'version_not_found',
    });
  });
});

// ── diffSummary ────────────────────────────────────────────────────────────────

describe('diffSummary', () => {
  it('classifies new, modified and deleted keys vs the published snapshot', async () => {
    vi.mocked(exportService.buildFlatSnapshot).mockResolvedValue({
      en: { 'a.b': 'A', 'new.key': 'N', 'mod.key': 'changed' },
    } as never);
    vi.mocked(versionsRepo.getCurrentPublished).mockResolvedValue({
      snapshotData: { en: { 'a.b': 'A', 'mod.key': 'orig', 'gone.key': 'X' } },
    } as never);
    const res = await new VersionsService(h.ctx).diffSummary();
    expect(res.newKeys).toBe(1); // new.key
    expect(res.modifiedKeys).toBe(1); // mod.key
    expect(res.deletedKeys).toBe(1); // gone.key
    expect(res.samples.some((s) => s.keyPath === 'new.key' && s.before === null)).toBe(true);
    expect(res.samples.some((s) => s.keyPath === 'mod.key' && s.before === 'orig')).toBe(true);
  });

  it('treats everything as new when there is no published version', async () => {
    vi.mocked(exportService.buildFlatSnapshot).mockResolvedValue({ en: { 'a.b': 'A' } } as never);
    vi.mocked(versionsRepo.getCurrentPublished).mockResolvedValue(null as never);
    const res = await new VersionsService(h.ctx).diffSummary();
    expect(res).toMatchObject({ newKeys: 1, modifiedKeys: 0, deletedKeys: 0 });
  });
});

// ── publish ────────────────────────────────────────────────────────────────────

describe('publish', () => {
  it('throws when there are no drafts', async () => {
    vi.mocked(valuesRepo.countDrafts).mockResolvedValue(0);
    await expect(new VersionsService(h.ctx).publish({})).rejects.toMatchObject({
      constructor: BadRequestError, code: 'no_drafts_to_publish',
    });
  });

  it('snapshots, promotes drafts, records the PUBLISH change + notification, then announces', async () => {
    vi.mocked(valuesRepo.countDrafts).mockResolvedValue(3);
    vi.mocked(exportService.buildFlatSnapshot).mockResolvedValue({ en: { 'a.b': 'A' } } as never);
    vi.mocked(versionsRepo.getCurrentPublished).mockResolvedValue(null as never);
    vi.mocked(versionsRepo.create).mockResolvedValue({ id: 'v2', versionNumber: 2 } as never);

    const res = await new VersionsService(h.ctx).publish({ label: 'rls' });
    expect(res).toMatchObject({ id: 'v2', versionNumber: 2 });
    expect(versionsRepo.create).toHaveBeenCalledWith(
      h.tx, expect.objectContaining({ status: 'PUBLISHED', publishedBy: 'u1', syncStatus: 'PENDING' }),
    );
    expect(valuesRepo.promoteAllDraftsToPublished).toHaveBeenCalledWith(h.tx);
    expect(h.tx.translation_change.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ changeType: 'PUBLISH', newValue: 'v2', keyId: null }) }),
    );
    expect(notificationsRepo.create).toHaveBeenCalledWith(
      h.tx, expect.objectContaining({ type: 'VERSION_PUBLISHED' }),
    );
    // announce → cache scan + enqueue.
    expect(h.redis.scan).toHaveBeenCalled();
    expect(enqueuePostPublishSync).toHaveBeenCalledWith({ versionId: 'v2' });
  });
});

// ── restore ────────────────────────────────────────────────────────────────────

describe('restore', () => {
  it('throws NotFoundError for an unknown version', async () => {
    vi.mocked(versionsRepo.getById).mockResolvedValue(null as never);
    await expect(new VersionsService(h.ctx).restore('v9')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('upserts snapshot values as DRAFT for known langs/keys and writes a RESTORE row', async () => {
    vi.mocked(versionsRepo.getById).mockResolvedValue({
      id: 'v1', versionNumber: 1, snapshotData: { en: { 'a.b': 'A' }, xx: { 'a.b': 'ignored' } },
    } as never);
    h.prisma.translation_language.findMany.mockResolvedValue([{ id: 'lang-en', code: 'en' }]);
    h.tx.translation_key.findUnique.mockResolvedValue({ id: 'key-1' });

    await new VersionsService(h.ctx).restore('v1');
    expect(valuesRepo.upsert).toHaveBeenCalledWith(
      h.tx, 'key-1', 'lang-en', expect.objectContaining({ value: 'A', status: 'DRAFT' }),
    );
    // xx lang has no match → not upserted again.
    expect(valuesRepo.upsert).toHaveBeenCalledTimes(1);
    expect(historyRepo.create).toHaveBeenCalledWith(
      h.tx, expect.objectContaining({ changeType: 'RESTORE', keyId: null, newValue: 'v1' }),
    );
  });

  it('skips snapshot keys that no longer exist in the DB', async () => {
    vi.mocked(versionsRepo.getById).mockResolvedValue({
      id: 'v1', versionNumber: 1, snapshotData: { en: { 'gone.key': 'G' } },
    } as never);
    h.prisma.translation_language.findMany.mockResolvedValue([{ id: 'lang-en', code: 'en' }]);
    h.tx.translation_key.findUnique.mockResolvedValue(null);
    await new VersionsService(h.ctx).restore('v1');
    expect(valuesRepo.upsert).not.toHaveBeenCalled();
  });
});

// ── retrySync ──────────────────────────────────────────────────────────────────

describe('retrySync', () => {
  it('throws NotFoundError for an unknown version', async () => {
    vi.mocked(versionsRepo.getById).mockResolvedValue(null as never);
    await expect(new VersionsService(h.ctx).retrySync('v9')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('resets sync status to PENDING and re-enqueues', async () => {
    vi.mocked(versionsRepo.getById).mockResolvedValue({ id: 'v1' } as never);
    await expect(new VersionsService(h.ctx).retrySync('v1')).resolves.toEqual({ ok: true });
    expect(versionsRepo.updateSyncStatus).toHaveBeenCalledWith(h.prisma, 'v1', 'PENDING', null);
    expect(enqueuePostPublishSync).toHaveBeenCalledWith({ versionId: 'v1' });
  });
});

// ── announceCatalogChange ──────────────────────────────────────────────────────

describe('announceCatalogChange', () => {
  it('no-ops for an empty versionId', async () => {
    await announceCatalogChange(h.ctx, '');
    expect(h.redis.scan).not.toHaveBeenCalled();
    expect(enqueuePostPublishSync).not.toHaveBeenCalled();
  });

  it('scans+deletes cache keys then enqueues', async () => {
    h.redis.scan
      .mockResolvedValueOnce(['5', ['tm:published:en']])
      .mockResolvedValueOnce(['0', []]);
    await announceCatalogChange(h.ctx, 'v1');
    expect(h.redis.pipeline).toHaveBeenCalled();
    expect(enqueuePostPublishSync).toHaveBeenCalledWith({ versionId: 'v1' });
  });

  it('still enqueues when cache invalidation throws', async () => {
    h.redis.scan.mockRejectedValue(new Error('redis down'));
    await announceCatalogChange(h.ctx, 'v1');
    expect(h.logger.error).toHaveBeenCalled();
    expect(enqueuePostPublishSync).toHaveBeenCalledWith({ versionId: 'v1' });
  });

  it('logs but does not throw when enqueue fails', async () => {
    vi.mocked(enqueuePostPublishSync).mockRejectedValueOnce(new Error('queue down'));
    await expect(announceCatalogChange(h.ctx, 'v1')).resolves.toBeUndefined();
    expect(h.logger.error).toHaveBeenCalled();
  });
});
