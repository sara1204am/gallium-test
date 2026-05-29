/**
 * Export service — round-trip and ZIP packaging.
 *
 * The single-language path runs through `unflattenKeys`, so a flat row set
 * comes back as a nested JSON tree identical to what `messages/<lang>.json`
 * carries on disk. The ZIP path packages one nested-JSON file per locale
 * using fflate, decompressed here to assert the file inventory.
 */
import { describe, expect, it, vi } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import type { PrismaClient } from '@prisma/client';
import type { RequestContext } from '@/server/http/context';
import { ExportService, buildFlatSnapshot } from '../export.service';

function makeCtx(values: Array<{
  value: string;
  status: 'PUBLISHED' | 'DRAFT';
  key: { keyPath: string };
  language: { code: string };
}>): RequestContext {
  const prisma = {
    translation_value: {
      findMany: vi.fn().mockResolvedValue(values),
    },
  } as unknown as PrismaClient;
  return {
    requestId: 'r1',
    ip: '127.0.0.1',
    prisma,
    prismaReplica: null,
    redis: {} as never,
    qc: {} as never,
    logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), child: () => ({ info: vi.fn() }) } as never,
  };
}

describe('buildFlatSnapshot', () => {
  it('excludes DRAFT rows when status=published', async () => {
    const ctx = makeCtx([
      { value: 'Sign in', status: 'PUBLISHED', key: { keyPath: 'auth.title' }, language: { code: 'en' } },
      { value: 'PROBANDO', status: 'DRAFT', key: { keyPath: 'auth.title' }, language: { code: 'es' } },
    ]);
    const snap = await buildFlatSnapshot(ctx.prisma, 'published');
    expect(snap.en?.['auth.title']).toBe('Sign in');
    expect(snap.es).toBeUndefined();
  });

  it('prefers DRAFT over PUBLISHED when status=draft', async () => {
    const ctx = makeCtx([
      { value: 'Sign in', status: 'PUBLISHED', key: { keyPath: 'auth.title' }, language: { code: 'en' } },
      { value: 'Sign in v2', status: 'DRAFT', key: { keyPath: 'auth.title' }, language: { code: 'en' } },
    ]);
    const snap = await buildFlatSnapshot(ctx.prisma, 'draft');
    expect(snap.en?.['auth.title']).toBe('Sign in v2');
  });

  it('drops empty string values', async () => {
    const ctx = makeCtx([
      { value: '', status: 'PUBLISHED', key: { keyPath: 'auth.title' }, language: { code: 'en' } },
      { value: 'kept', status: 'PUBLISHED', key: { keyPath: 'auth.body' }, language: { code: 'en' } },
    ]);
    const snap = await buildFlatSnapshot(ctx.prisma, 'published');
    expect(snap.en).toEqual({ 'auth.body': 'kept' });
  });
});

describe('ExportService.buildExport', () => {
  it('round-trips a single language as nested JSON', async () => {
    const ctx = makeCtx([
      { value: 'Sign in', status: 'PUBLISHED', key: { keyPath: 'auth.login.title' }, language: { code: 'en' } },
      { value: 'Welcome', status: 'PUBLISHED', key: { keyPath: 'auth.login.body' }, language: { code: 'en' } },
    ]);
    const svc = new ExportService(ctx);
    const out = await svc.buildExport({ status: 'published', format: 'single', lang: 'en' });
    expect(out.contentType).toBe('application/json; charset=utf-8');
    expect(out.filename).toBe('en.json');
    const parsed = JSON.parse(out.data.toString('utf-8'));
    expect(parsed).toEqual({ auth: { login: { title: 'Sign in', body: 'Welcome' } } });
  });

  it('returns an empty object when the requested lang has no values', async () => {
    const ctx = makeCtx([
      { value: 'x', status: 'PUBLISHED', key: { keyPath: 'a' }, language: { code: 'en' } },
    ]);
    const svc = new ExportService(ctx);
    const out = await svc.buildExport({ status: 'published', format: 'single', lang: 'fr' });
    expect(JSON.parse(out.data.toString('utf-8'))).toEqual({});
  });

  it('packages every locale into a ZIP with the correct file names', async () => {
    const ctx = makeCtx([
      { value: 'Sign in', status: 'PUBLISHED', key: { keyPath: 'auth.title' }, language: { code: 'en' } },
      { value: 'Iniciar sesión', status: 'PUBLISHED', key: { keyPath: 'auth.title' }, language: { code: 'es' } },
      { value: 'Se connecter', status: 'PUBLISHED', key: { keyPath: 'auth.title' }, language: { code: 'fr' } },
    ]);
    const svc = new ExportService(ctx);
    const out = await svc.buildExport({ status: 'published', format: 'zip' });
    expect(out.contentType).toBe('application/zip');
    expect(out.filename).toMatch(/^translations-published-\d{8}\.zip$/);
    const unzipped = unzipSync(new Uint8Array(out.data));
    const names = Object.keys(unzipped).sort();
    expect(names).toEqual(['en.json', 'es.json', 'fr.json']);
    // Spot-check that each file is valid nested JSON.
    expect(JSON.parse(strFromU8(unzipped['en.json']!))).toEqual({ auth: { title: 'Sign in' } });
    expect(JSON.parse(strFromU8(unzipped['es.json']!))).toEqual({ auth: { title: 'Iniciar sesión' } });
    expect(JSON.parse(strFromU8(unzipped['fr.json']!))).toEqual({ auth: { title: 'Se connecter' } });
  });
});
