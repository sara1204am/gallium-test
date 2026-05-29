/**
 * Versions service — diff summary + list mapping.
 *
 * Publish/restore mutate many tables through repository helpers, so the
 * full transaction path is verified via the Playwright spec against a real
 * DB. Here we exercise the pure-logic surfaces:
 *
 *   - `diffSummary()` correctly categorises new/modified/deleted keys when
 *     the latest published snapshot diverges from the draft snapshot.
 *   - `listVersions()` maps repo rows to DTOs and uses the snapshot key
 *     count derived from the flat structure.
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import type { RequestContext } from '@/server/http/context';

vi.mock('@/server/repositories/translations/versions.repo', () => ({
  list: vi.fn(),
  getById: vi.fn(),
  getCurrentPublished: vi.fn(),
  create: vi.fn(),
}));
vi.mock('@/server/repositories/translations/values.repo', () => ({
  countDrafts: vi.fn(),
  promoteAllDraftsToPublished: vi.fn(),
  upsert: vi.fn(),
}));
vi.mock('@/server/repositories/translations/history.repo', () => ({ create: vi.fn() }));
vi.mock('@/server/repositories/translations/notifications.repo', () => ({ create: vi.fn() }));
vi.mock('@/server/queues/translation-ai.queue', () => ({
  enqueuePostPublishSync: vi.fn(),
}));

import * as versionsRepo from '@/server/repositories/translations/versions.repo';
import { VersionsService } from '../versions.service';

function makeCtx(values: Array<{
  value: string;
  status: 'PUBLISHED' | 'DRAFT';
  key: { keyPath: string };
  language: { code: string };
}>): RequestContext {
  const prisma = {
    translation_value: { findMany: vi.fn().mockResolvedValue(values) },
  } as unknown as PrismaClient;
  return {
    requestId: 'r1',
    ip: '127.0.0.1',
    prisma,
    prismaReplica: null,
    redis: {} as never,
    qc: {} as never,
    logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), child: () => ({ info: vi.fn() }) } as never,
    user: { id: 'u1', email: 'a@b.com', roles: ['admin'], officeIds: [] },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('VersionsService.diffSummary', () => {
  it('counts new keys when draft has paths missing from the latest published', async () => {
    const ctx = makeCtx([
      { value: 'New value', status: 'DRAFT', key: { keyPath: 'feature.flag' }, language: { code: 'en' } },
    ]);
    vi.mocked(versionsRepo.getCurrentPublished).mockResolvedValue({
      snapshotData: { en: { 'app.title': 'Old' } },
    } as never);
    const svc = new VersionsService(ctx);
    const diff = await svc.diffSummary();
    expect(diff.newKeys).toBe(1);
    expect(diff.modifiedKeys).toBe(0);
    expect(diff.deletedKeys).toBe(1); // 'app.title' is no longer in draft
    expect(diff.samples).toEqual([
      { keyPath: 'feature.flag', lang: 'en', before: null, after: 'New value' },
    ]);
  });

  it('counts modified keys when a value changes between published and draft', async () => {
    const ctx = makeCtx([
      { value: 'New title', status: 'DRAFT', key: { keyPath: 'app.title' }, language: { code: 'en' } },
    ]);
    vi.mocked(versionsRepo.getCurrentPublished).mockResolvedValue({
      snapshotData: { en: { 'app.title': 'Old title' } },
    } as never);
    const svc = new VersionsService(ctx);
    const diff = await svc.diffSummary();
    expect(diff.modifiedKeys).toBe(1);
    expect(diff.newKeys).toBe(0);
    expect(diff.deletedKeys).toBe(0);
    expect(diff.samples[0]).toEqual({
      keyPath: 'app.title',
      lang: 'en',
      before: 'Old title',
      after: 'New title',
    });
  });

  it('treats an empty current published version as "all keys are new"', async () => {
    const ctx = makeCtx([
      { value: 'one', status: 'PUBLISHED', key: { keyPath: 'a' }, language: { code: 'en' } },
      { value: 'two', status: 'PUBLISHED', key: { keyPath: 'b' }, language: { code: 'en' } },
    ]);
    vi.mocked(versionsRepo.getCurrentPublished).mockResolvedValue(null);
    const svc = new VersionsService(ctx);
    const diff = await svc.diffSummary();
    expect(diff.newKeys).toBe(2);
    expect(diff.modifiedKeys).toBe(0);
    expect(diff.deletedKeys).toBe(0);
  });

  it('caps the samples array at 30 entries', async () => {
    const values = Array.from({ length: 50 }).map((_, i) => ({
      value: `val-${i}`,
      status: 'DRAFT' as const,
      key: { keyPath: `key.${i}` },
      language: { code: 'en' },
    }));
    const ctx = makeCtx(values);
    vi.mocked(versionsRepo.getCurrentPublished).mockResolvedValue(null);
    const svc = new VersionsService(ctx);
    const diff = await svc.diffSummary();
    expect(diff.samples).toHaveLength(30);
  });
});

describe('VersionsService.listVersions', () => {
  it('maps repository rows to DTOs with a derived keyCount', async () => {
    const ctx = makeCtx([]);
    vi.mocked(versionsRepo.list).mockResolvedValue([
      {
        id: 'v1',
        versionNumber: 1,
        label: 'first',
        status: 'PUBLISHED',
        publishedAt: new Date('2024-01-01'),
        publishedBy: 'u1',
        snapshotData: { en: { 'a.b': '1', 'a.c': '2' }, es: { 'a.b': '1' } },
        syncStatus: 'COMPLETED',
        syncError: null,
        createdAt: new Date('2024-01-01'),
      },
    ] as never);
    const svc = new VersionsService(ctx);
    const out = await svc.listVersions();
    expect(out).toHaveLength(1);
    expect(out[0]?.label).toBe('first');
    expect(out[0]?.keyCount).toBe(2); // Counts unique keyPaths across all langs.
  });

  it('returns an empty array when the repo has no rows', async () => {
    const ctx = makeCtx([]);
    vi.mocked(versionsRepo.list).mockResolvedValue([]);
    const svc = new VersionsService(ctx);
    expect(await svc.listVersions()).toEqual([]);
  });
});
