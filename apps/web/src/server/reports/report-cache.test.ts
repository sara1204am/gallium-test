import { describe, it, expect, vi, beforeEach } from 'vitest';

const ttl = vi.hoisted(() => ({ value: 300 }));
vi.mock('./settings/get-settings', () => ({
  getReportSettings: vi.fn(async () => ({ cacheTtlSeconds: ttl.value })),
}));

import {
  reportCacheKey,
  readReportCache,
  writeReportCache,
  getReportCacheStats,
  reportCacheEnabled,
} from './report-cache';

function fakeRedis() {
  return {
    get: vi.fn(async (_k?: string) => null as string | null),
    set: vi.fn(async () => 'OK'),
    incr: vi.fn(async () => 1),
  };
}

beforeEach(() => { ttl.value = 300; });

describe('reportCacheKey', () => {
  it('is deterministic and user-scoped (RLS safety)', () => {
    const a = reportCacheKey({ templateId: 't1', output: 'pdf', userId: 'u1', params: { x: 1 } });
    const b = reportCacheKey({ templateId: 't1', output: 'pdf', userId: 'u1', params: { x: 1 } });
    const other = reportCacheKey({ templateId: 't1', output: 'pdf', userId: 'u2', params: { x: 1 } });
    expect(a).toBe(b);
    expect(a).not.toBe(other);
    expect(a.startsWith('rptc:t1:pdf:')).toBe(true);
  });
});

describe('readReportCache', () => {
  it('returns the cached value and records a hit', async () => {
    const r = fakeRedis();
    r.get.mockResolvedValue(JSON.stringify({ generatedReportId: 'g1', hash: 'h1' }));
    const res = await readReportCache(r as never, 'k');
    expect(res).toEqual({ generatedReportId: 'g1', hash: 'h1' });
    expect(r.incr).toHaveBeenCalledWith('rptc:stats:hits');
  });

  it('returns null and records a miss when absent', async () => {
    const r = fakeRedis();
    const res = await readReportCache(r as never, 'k');
    expect(res).toBeNull();
    expect(r.incr).toHaveBeenCalledWith('rptc:stats:misses');
  });

  it('does nothing when the cache is disabled (TTL 0)', async () => {
    ttl.value = 0;
    expect(await reportCacheEnabled()).toBe(false);
    const r = fakeRedis();
    expect(await readReportCache(r as never, 'k')).toBeNull();
    expect(r.incr).not.toHaveBeenCalled();
  });
});

describe('writeReportCache', () => {
  it('SETs with the configured TTL', async () => {
    const r = fakeRedis();
    await writeReportCache(r as never, 'k', { generatedReportId: 'g1', hash: 'h1' });
    expect(r.set).toHaveBeenCalledWith('k', JSON.stringify({ generatedReportId: 'g1', hash: 'h1' }), 'EX', 300);
  });

  it('is a no-op when disabled', async () => {
    ttl.value = 0;
    const r = fakeRedis();
    await writeReportCache(r as never, 'k', { generatedReportId: 'g1', hash: null });
    expect(r.set).not.toHaveBeenCalled();
  });
});

describe('getReportCacheStats', () => {
  it('computes the hit rate', async () => {
    const r = fakeRedis();
    r.get.mockImplementation(async (k?: string) => ((k ?? '').includes('hits') ? '3' : '1'));
    expect(await getReportCacheStats(r as never)).toEqual({ hits: 3, misses: 1, hitRate: 75 });
  });
});
