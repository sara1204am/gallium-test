/**
 * Bootstrap service — focused unit tests with mocked Prisma.
 *
 * Full end-to-end coverage (transaction semantics, FK ordering, snapshot
 * write) is exercised by the Playwright spec which hits a real DB. Here we
 * verify the two cheap-but-critical contracts:
 *
 *   1. Idempotency — re-running with `reset = false` after bootstrap is a no-op.
 *   2. Reset path — when `reset = true`, every translation_* table is wiped
 *      *before* re-population (verified by argument order on the tx mock).
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { PrismaClient } from '@prisma/client';

import { runBootstrap } from '../bootstrap.service';

function makePrismaMock(opts: { bootstrapCompleted: boolean }) {
  const settings = {
    findUnique: vi.fn().mockResolvedValue({
      id: 'singleton',
      bootstrapCompleted: opts.bootstrapCompleted,
    }),
    update: vi.fn().mockResolvedValue({}),
  };

  // Track every tx call so we can assert ordering.
  const txCalls: string[] = [];
  const txMock = {
    glossary_translation: { deleteMany: vi.fn(async () => txCalls.push('glossary_translation.deleteMany')) },
    translation_change: {
      deleteMany: vi.fn(async () => txCalls.push('translation_change.deleteMany')),
      createMany: vi.fn(async () => txCalls.push('translation_change.createMany')),
    },
    translation_value: {
      deleteMany: vi.fn(async () => txCalls.push('translation_value.deleteMany')),
      createMany: vi.fn(async () => txCalls.push('translation_value.createMany')),
    },
    translation_version: {
      deleteMany: vi.fn(async () => txCalls.push('translation_version.deleteMany')),
      create: vi.fn(async () => {
        txCalls.push('translation_version.create');
        return {};
      }),
    },
    translation_key: {
      deleteMany: vi.fn(async () => txCalls.push('translation_key.deleteMany')),
      create: vi.fn(async ({ data }: { data: { id: string } }) => {
        txCalls.push('translation_key.create');
        return { id: data.id };
      }),
    },
    translation_language: {
      deleteMany: vi.fn(async () => txCalls.push('translation_language.deleteMany')),
      create: vi.fn(async ({ data }: { data: { id: string } }) => {
        txCalls.push('translation_language.create');
        return { id: data.id };
      }),
    },
    translation_notification: { create: vi.fn(async () => txCalls.push('translation_notification.create')) },
    translation_module_settings: { update: vi.fn(async () => txCalls.push('translation_module_settings.update')) },
  };

  const prisma = {
    translation_module_settings: settings,
    $transaction: vi.fn(async (cb: (tx: typeof txMock) => Promise<void>) => {
      await cb(txMock);
    }),
  } as unknown as PrismaClient;

  return { prisma, settings, txMock, txCalls };
}

// Use a tiny in-memory fixture instead of real files. Bootstrap reads
// messages/*.json off disk, so we point it at a temp dir we build per test.
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

function makeMessagesDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'tm-bootstrap-'));
  writeFileSync(join(dir, 'en.json'), JSON.stringify({ app: { title: 'App' } }));
  writeFileSync(join(dir, 'es.json'), JSON.stringify({ app: { title: 'Aplicación' } }));
  return dir;
}

describe('runBootstrap — idempotency', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns a no-op result when bootstrapCompleted=true and reset=false', async () => {
    const { prisma } = makePrismaMock({ bootstrapCompleted: true });
    const dir = makeMessagesDir();
    const res = await runBootstrap(prisma, { messagesDir: dir });
    expect(res).toEqual({ languages: 0, keys: 0, values: 0, versionId: '', reset: false });
    // The early-return path must not open a transaction.
    expect(vi.mocked(prisma.$transaction)).not.toHaveBeenCalled();
  });

  it('runs the full transaction when bootstrapCompleted=false', async () => {
    const { prisma, txCalls } = makePrismaMock({ bootstrapCompleted: false });
    const dir = makeMessagesDir();
    const res = await runBootstrap(prisma, { messagesDir: dir });
    expect(res.languages).toBe(2);
    expect(res.keys).toBe(1);
    expect(res.values).toBe(2);
    expect(res.versionId).not.toBe('');
    expect(res.reset).toBe(false);
    expect(txCalls).toContain('translation_language.create');
    expect(txCalls).toContain('translation_key.create');
    expect(txCalls).toContain('translation_value.createMany');
    expect(txCalls).toContain('translation_version.create');
    expect(txCalls).toContain('translation_notification.create');
    expect(txCalls).toContain('translation_module_settings.update');
  });

  it('throws when the messages dir is missing', async () => {
    const { prisma } = makePrismaMock({ bootstrapCompleted: false });
    await expect(runBootstrap(prisma, { messagesDir: '/no/such/dir' })).rejects.toThrow(
      /messages_dir_missing/,
    );
  });

  it('throws when the singleton settings row is missing', async () => {
    const { prisma } = makePrismaMock({ bootstrapCompleted: false });
    vi.mocked(prisma.translation_module_settings.findUnique).mockResolvedValueOnce(null);
    const dir = makeMessagesDir();
    await expect(runBootstrap(prisma, { messagesDir: dir })).rejects.toThrow(/settings_singleton_missing/);
  });
});

describe('runBootstrap — reset path', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('wipes existing translation_* tables before re-population', async () => {
    // Reset=true with an empty dir of one lang to keep the test fast.
    const dir = mkdtempSync(join(tmpdir(), 'tm-reset-'));
    writeFileSync(join(dir, 'en.json'), JSON.stringify({ a: 'x' }));

    const { prisma, txCalls } = makePrismaMock({ bootstrapCompleted: true });
    const res = await runBootstrap(prisma, { messagesDir: dir, reset: true });
    expect(res.reset).toBe(true);
    expect(res.languages).toBe(1);
    expect(res.keys).toBe(1);

    // Every delete must happen before the first create.
    const firstCreate = txCalls.findIndex((c) => c.endsWith('.create') || c.endsWith('.createMany'));
    const deletes = [
      'glossary_translation.deleteMany',
      'translation_change.deleteMany',
      'translation_value.deleteMany',
      'translation_version.deleteMany',
      'translation_key.deleteMany',
      'translation_language.deleteMany',
    ];
    for (const d of deletes) {
      expect(txCalls.indexOf(d)).toBeGreaterThan(-1);
      expect(txCalls.indexOf(d)).toBeLessThan(firstCreate);
    }
  });

  it('skips the bootstrapCompleted gate when reset=true', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tm-reset2-'));
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'en.json'), JSON.stringify({ k: 'v' }));
    const { prisma } = makePrismaMock({ bootstrapCompleted: true });
    const res = await runBootstrap(prisma, { messagesDir: dir, reset: true });
    // Should have executed (not a no-op).
    expect(res.values).toBeGreaterThan(0);
    expect(vi.mocked(prisma.$transaction)).toHaveBeenCalledTimes(1);
  });
});
