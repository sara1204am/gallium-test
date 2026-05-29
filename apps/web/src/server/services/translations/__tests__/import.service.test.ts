/**
 * Import service — analyze phase.
 *
 * The wizard's Step 2 preview is driven by `analyze()`. We verify:
 *   - It rejects unknown languages early (before any DB writes).
 *   - It separates incoming keys into new/modified/unchanged correctly.
 *   - It silently filters key paths that fail the FR-10 regex.
 *
 * The `apply()` mutation goes through several repos; the full path is
 * exercised by the Playwright spec against a real DB.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import type { RequestContext } from '@/server/http/context';
import { ImportService } from '../import.service';
import { BadRequestError } from '@/server/http/errors';

function makeCtx(opts: {
  languages: Array<{ id: string; code: string }>;
  values: Array<{ value: string; key: { keyPath: string }; language: { code: string } }>;
  keys: Array<{ keyPath: string }>;
}): RequestContext {
  const prisma = {
    translation_language: { findMany: vi.fn().mockResolvedValue(opts.languages) },
    translation_value: { findMany: vi.fn().mockResolvedValue(opts.values) },
    translation_key: { findMany: vi.fn().mockResolvedValue(opts.keys) },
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

describe('ImportService.analyze', () => {
  it('throws BadRequestError when no files are uploaded', async () => {
    const ctx = makeCtx({ languages: [], values: [], keys: [] });
    const svc = new ImportService(ctx);
    await expect(svc.analyze([])).rejects.toBeInstanceOf(BadRequestError);
  });

  it('throws BadRequestError for an unknown language code', async () => {
    const ctx = makeCtx({
      languages: [{ id: 'l-en', code: 'en' }],
      values: [],
      keys: [],
    });
    const svc = new ImportService(ctx);
    await expect(svc.analyze([{ lang: 'zz', json: { a: 'b' } }])).rejects.toBeInstanceOf(BadRequestError);
  });

  it('classifies a brand new key as `newKeys`', async () => {
    const ctx = makeCtx({
      languages: [{ id: 'l-en', code: 'en' }],
      values: [],
      keys: [],
    });
    const svc = new ImportService(ctx);
    const analysis = await svc.analyze([
      { lang: 'en', json: { app: { title: 'App' } } },
    ]);
    expect(analysis.newKeys).toHaveLength(1);
    expect(analysis.newKeys[0]).toMatchObject({
      keyPath: 'app.title',
      lang: 'en',
      current: null,
      incoming: 'App',
    });
    expect(analysis.modified).toHaveLength(0);
    expect(analysis.unchanged).toBe(0);
  });

  it('classifies a value change as `modified`', async () => {
    const ctx = makeCtx({
      languages: [{ id: 'l-en', code: 'en' }],
      values: [{ value: 'Old', key: { keyPath: 'app.title' }, language: { code: 'en' } }],
      keys: [{ keyPath: 'app.title' }],
    });
    const svc = new ImportService(ctx);
    const analysis = await svc.analyze([{ lang: 'en', json: { app: { title: 'New' } } }]);
    expect(analysis.modified).toHaveLength(1);
    expect(analysis.modified[0]).toMatchObject({
      keyPath: 'app.title',
      current: 'Old',
      incoming: 'New',
    });
    expect(analysis.newKeys).toHaveLength(0);
  });

  it('counts an identical value as `unchanged`', async () => {
    const ctx = makeCtx({
      languages: [{ id: 'l-en', code: 'en' }],
      values: [{ value: 'Same', key: { keyPath: 'app.title' }, language: { code: 'en' } }],
      keys: [{ keyPath: 'app.title' }],
    });
    const svc = new ImportService(ctx);
    const analysis = await svc.analyze([{ lang: 'en', json: { app: { title: 'Same' } } }]);
    expect(analysis.unchanged).toBe(1);
    expect(analysis.newKeys).toHaveLength(0);
    expect(analysis.modified).toHaveLength(0);
  });

  it('drops key paths that fail the FR-10 regex', async () => {
    const ctx = makeCtx({
      languages: [{ id: 'l-en', code: 'en' }],
      values: [],
      keys: [],
    });
    const svc = new ImportService(ctx);
    const analysis = await svc.analyze([
      // The "has space" key is invalid and must be filtered silently.
      { lang: 'en', json: { 'has space': 'bad', validKey: 'good' } },
    ]);
    expect(analysis.newKeys.map((r) => r.keyPath)).toEqual(['validKey']);
  });

  it('combines new + modified + unchanged across a single file', async () => {
    const ctx = makeCtx({
      languages: [{ id: 'l-en', code: 'en' }],
      values: [
        { value: 'Same', key: { keyPath: 'app.unchanged' }, language: { code: 'en' } },
        { value: 'Old', key: { keyPath: 'app.modified' }, language: { code: 'en' } },
      ],
      keys: [{ keyPath: 'app.unchanged' }, { keyPath: 'app.modified' }],
    });
    const svc = new ImportService(ctx);
    const analysis = await svc.analyze([
      {
        lang: 'en',
        json: {
          app: {
            unchanged: 'Same',
            modified: 'New',
            brandNew: 'Hello',
          },
        },
      },
    ]);
    expect(analysis.newKeys.map((r) => r.keyPath)).toEqual(['app.brandNew']);
    expect(analysis.modified.map((r) => r.keyPath)).toEqual(['app.modified']);
    expect(analysis.unchanged).toBe(1);
    expect(analysis.files).toEqual([{ lang: 'en', total: 3 }]);
  });
});
