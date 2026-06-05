// OPFS quota policy (UPL-006).

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BLOCK_THRESHOLD_BYTES,
  WARN_THRESHOLD_BYTES,
  ambientVerdict,
  checkQuota,
  verdictFor,
  verdictForFile,
} from './quota';

const MB = 1024 * 1024;

afterEach(() => vi.unstubAllGlobals());

describe('verdictFor', () => {
  it('blocks a 5 MB file when only 8 MB is free', () => {
    // after = 8 - 5 = 3 MB < 10 MB floor → block.
    expect(verdictFor(8 * MB, 5 * MB)).toBe('block');
  });

  it('warns (non-blocking) when 30 MB free is below the warn threshold but the file fits', () => {
    // after = 30 - 5 = 25 MB > 10 MB floor, but 30 MB < 50 MB warn → warn.
    expect(verdictFor(30 * MB, 5 * MB)).toBe('warn');
  });

  it('is ok with ample headroom', () => {
    expect(verdictFor(500 * MB, 5 * MB)).toBe('ok');
  });

  it('blocks when the file alone would breach the floor', () => {
    expect(verdictFor(60 * MB, 55 * MB)).toBe('block');
  });
});

describe('ambientVerdict', () => {
  it('maps free space directly to a verdict (no file)', () => {
    expect(ambientVerdict(BLOCK_THRESHOLD_BYTES - 1)).toBe('block');
    expect(ambientVerdict(WARN_THRESHOLD_BYTES - 1)).toBe('warn');
    expect(ambientVerdict(WARN_THRESHOLD_BYTES + 1)).toBe('ok');
  });
});

describe('checkQuota', () => {
  it('computes free = quota - usage from the estimate', async () => {
    vi.stubGlobal('navigator', {
      storage: { estimate: async () => ({ usage: 20 * MB, quota: 100 * MB }) },
    });
    const est = await checkQuota();
    expect(est.usage).toBe(20 * MB);
    expect(est.quota).toBe(100 * MB);
    expect(est.free).toBe(80 * MB);
  });

  it('degrades to unbounded free when the API is unavailable', async () => {
    vi.stubGlobal('navigator', {});
    const est = await checkQuota();
    expect(est.free).toBe(Number.POSITIVE_INFINITY);
  });
});

describe('verdictForFile', () => {
  it('blocks a 5 MB file given 8 MB free via the estimate', async () => {
    vi.stubGlobal('navigator', {
      storage: { estimate: async () => ({ usage: 92 * MB, quota: 100 * MB }) },
    });
    expect(await verdictForFile(5 * MB)).toBe('block');
  });
});
