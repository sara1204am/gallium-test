import { beforeEach, describe, expect, it, vi } from 'vitest';

// Mock the filesystem so the test never depends on the real messages/ dir.
vi.mock('node:fs', () => ({
  existsSync: vi.fn(),
  readdirSync: vi.fn(),
  readFileSync: vi.fn(),
}));

import * as valuesRepo from '@/server/repositories/translations/values.repo';
import * as historyRepo from '@/server/repositories/translations/history.repo';
import * as notificationsRepo from '@/server/repositories/translations/notifications.repo';
import * as versionsRepo from '@/server/repositories/translations/versions.repo';

vi.mock('@/server/repositories/translations/values.repo', () => ({
  getByKeyAndLang: vi.fn(),
  upsert: vi.fn(),
}));
vi.mock('@/server/repositories/translations/history.repo', () => ({ create: vi.fn() }));
vi.mock('@/server/repositories/translations/notifications.repo', () => ({ create: vi.fn() }));
vi.mock('@/server/repositories/translations/versions.repo', () => ({ getCurrentPublished: vi.fn() }));

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { SyncService } from './sync.service';
import { BadRequestError } from '@/server/http/errors';

function makeCtx() {
  const tx = {
    translation_key: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn().mockResolvedValue({}),
      findMany: vi.fn().mockResolvedValue([]),
    },
  };
  const prisma = {
    translation_language: { findMany: vi.fn().mockResolvedValue([{ id: 'lang-en', code: 'en' }]) },
    $transaction: vi.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(tx)),
  };
  return {
    ctx: {
      prisma: prisma as never,
      user: { id: 'u1', roles: ['admin'], email: 'e', officeIds: [] },
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never,
    } as never,
    prisma,
    tx,
  };
}

let h: ReturnType<typeof makeCtx>;
beforeEach(() => {
  vi.clearAllMocks();
  h = makeCtx();
  vi.mocked(existsSync).mockReturnValue(true);
  vi.mocked(versionsRepo.getCurrentPublished).mockResolvedValue(null as never);
});

describe('reloadFromSource — guards', () => {
  it('throws when the messages dir does not exist', async () => {
    vi.mocked(existsSync).mockReturnValue(false);
    await expect(new SyncService(h.ctx).reloadFromSource()).rejects.toMatchObject({
      constructor: BadRequestError, code: 'messages_dir_not_found',
    });
  });

  it('throws when there are no json files', async () => {
    vi.mocked(readdirSync).mockReturnValue(['README.md'] as never);
    await expect(new SyncService(h.ctx).reloadFromSource()).rejects.toMatchObject({
      constructor: BadRequestError, code: 'no_message_files',
    });
  });
});

describe('reloadFromSource — merge', () => {
  it('creates a brand-new key + DRAFT value with an IMPORT history row', async () => {
    vi.mocked(readdirSync).mockReturnValue(['en.json'] as never);
    vi.mocked(readFileSync).mockReturnValue(JSON.stringify({ common: { save: 'Save' } }));
    h.tx.translation_key.findUnique.mockResolvedValue(null);
    h.tx.translation_key.create.mockResolvedValue({ id: 'key-1', keyPath: 'common.save', isOrphaned: false });
    vi.mocked(valuesRepo.getByKeyAndLang).mockResolvedValue(null as never);

    const summary = await new SyncService(h.ctx).reloadFromSource();
    expect(summary.newKeys).toBe(1);
    expect(summary.draftedValues).toBe(1);
    expect(valuesRepo.upsert).toHaveBeenCalledWith(
      h.tx, 'key-1', 'lang-en', expect.objectContaining({ value: 'Save', status: 'DRAFT' }),
    );
    expect(historyRepo.create).toHaveBeenCalledWith(
      h.tx, expect.objectContaining({ changeType: 'IMPORT', newValue: 'Save' }),
    );
  });

  it('resurrects an orphaned key (unorphaned counter)', async () => {
    vi.mocked(readdirSync).mockReturnValue(['en.json'] as never);
    vi.mocked(readFileSync).mockReturnValue(JSON.stringify({ common: { save: 'Save' } }));
    h.tx.translation_key.findUnique.mockResolvedValue({ id: 'key-1', keyPath: 'common.save', isOrphaned: true });
    vi.mocked(valuesRepo.getByKeyAndLang).mockResolvedValue({ value: 'Save' } as never);

    const summary = await new SyncService(h.ctx).reloadFromSource();
    expect(summary.unorphaned).toBe(1);
    expect(h.tx.translation_key.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'key-1' }, data: { isOrphaned: false } }),
    );
  });

  it('skips a value the user manually edited since the last publish', async () => {
    vi.mocked(readdirSync).mockReturnValue(['en.json'] as never);
    vi.mocked(readFileSync).mockReturnValue(JSON.stringify({ common: { save: 'Save' } }));
    h.tx.translation_key.findUnique.mockResolvedValue({ id: 'key-1', keyPath: 'common.save', isOrphaned: false });
    // prior DB value differs from the last published snapshot → user edited it.
    vi.mocked(valuesRepo.getByKeyAndLang).mockResolvedValue({ value: 'Guardado-edit' } as never);
    vi.mocked(versionsRepo.getCurrentPublished).mockResolvedValue({
      snapshotData: { en: { 'common.save': 'Save-old' } },
    } as never);

    const summary = await new SyncService(h.ctx).reloadFromSource();
    expect(summary.skipped).toBe(1);
    expect(summary.draftedValues).toBe(0);
    expect(valuesRepo.upsert).not.toHaveBeenCalled();
  });

  it('no-ops when the prior value equals the incoming value', async () => {
    vi.mocked(readdirSync).mockReturnValue(['en.json'] as never);
    vi.mocked(readFileSync).mockReturnValue(JSON.stringify({ common: { save: 'Save' } }));
    h.tx.translation_key.findUnique.mockResolvedValue({ id: 'key-1', keyPath: 'common.save', isOrphaned: false });
    vi.mocked(valuesRepo.getByKeyAndLang).mockResolvedValue({ value: 'Save' } as never);

    const summary = await new SyncService(h.ctx).reloadFromSource();
    expect(summary.draftedValues).toBe(0);
    expect(valuesRepo.upsert).not.toHaveBeenCalled();
  });

  it('marks keys absent from the source as orphaned + emits a notification', async () => {
    vi.mocked(readdirSync).mockReturnValue(['en.json'] as never);
    vi.mocked(readFileSync).mockReturnValue(JSON.stringify({ common: { save: 'Save' } }));
    h.tx.translation_key.findUnique.mockResolvedValue({ id: 'key-1', keyPath: 'common.save', isOrphaned: false });
    vi.mocked(valuesRepo.getByKeyAndLang).mockResolvedValue({ value: 'Save' } as never);
    // present-in-source set has key-1; the full key list also has a stale key-2.
    h.tx.translation_key.findMany
      .mockResolvedValueOnce([{ id: 'key-1' }]) // stillThere (by keyPath in source)
      .mockResolvedValueOnce([{ id: 'key-1', isOrphaned: false }, { id: 'key-2', isOrphaned: false }]); // all keys

    const summary = await new SyncService(h.ctx).reloadFromSource();
    expect(summary.orphaned).toBe(1);
    expect(h.tx.translation_key.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'key-2' }, data: { isOrphaned: true } }),
    );
    expect(notificationsRepo.create).toHaveBeenCalledWith(
      h.tx, expect.objectContaining({ type: 'KEY_ORPHANED' }),
    );
  });

  it('ignores a value for a language not configured in the DB', async () => {
    vi.mocked(readdirSync).mockReturnValue(['en.json', 'zz.json'] as never);
    vi.mocked(readFileSync).mockImplementation(((p: unknown) =>
      String(p).includes('zz')
        ? JSON.stringify({ common: { save: 'ZZ' } })
        : JSON.stringify({ common: { save: 'Save' } })) as never);
    h.tx.translation_key.findUnique.mockResolvedValue({ id: 'key-1', keyPath: 'common.save', isOrphaned: false });
    vi.mocked(valuesRepo.getByKeyAndLang).mockResolvedValue(null as never);
    // Only 'en' is a configured language; 'zz' has no lang row → skipped.

    const summary = await new SyncService(h.ctx).reloadFromSource();
    // Only the en value got drafted.
    expect(summary.draftedValues).toBe(1);
  });
});
