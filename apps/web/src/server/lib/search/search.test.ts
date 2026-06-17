import { describe, expect, it } from 'vitest';
import { matchFilter, prefixThenContains } from './types';
import { parseTypesParam, selectProviders, SEARCH_PROVIDERS } from './registry';

describe('matchFilter', () => {
  it('builds a case-insensitive prefix filter', () => {
    expect(matchFilter('prefix', 'ab')).toEqual({ startsWith: 'ab', mode: 'insensitive' });
  });
  it('builds a case-insensitive substring filter', () => {
    expect(matchFilter('substring', 'ab')).toEqual({ contains: 'ab', mode: 'insensitive' });
  });
});

describe('prefixThenContains', () => {
  it('skips the substring pass when the prefix pass fills the limit', async () => {
    let substringRan = false;
    const out = await prefixThenContains({
      limit: 2,
      keyOf: (r: { id: string }) => r.id,
      run: async (mode) => {
        if (mode === 'substring') substringRan = true;
        return mode === 'prefix' ? [{ id: 'a' }, { id: 'b' }] : [{ id: 'c' }];
      },
    });
    expect(out.map((r) => r.id)).toEqual(['a', 'b']);
    expect(substringRan).toBe(false);
  });

  it('merges de-duplicated substring results when the prefix pass is thin', async () => {
    const out = await prefixThenContains({
      limit: 3,
      keyOf: (r: { id: string }) => r.id,
      run: async (mode) =>
        mode === 'prefix' ? [{ id: 'a' }] : [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
    });
    expect(out.map((r) => r.id)).toEqual(['a', 'b', 'c']);
  });

  it('caps the merged result at the limit', async () => {
    const out = await prefixThenContains({
      limit: 2,
      keyOf: (r: { id: string }) => r.id,
      run: async (mode) =>
        mode === 'prefix' ? [{ id: 'a' }] : [{ id: 'b' }, { id: 'c' }, { id: 'd' }],
    });
    expect(out.map((r) => r.id)).toEqual(['a', 'b']);
  });
});

describe('parseTypesParam', () => {
  it('returns null for absent/empty/unknown', () => {
    expect(parseTypesParam(null)).toBeNull();
    expect(parseTypesParam('')).toBeNull();
    expect(parseTypesParam('nope,bogus')).toBeNull();
  });
  it('parses known types and drops unknown ones', () => {
    expect(parseTypesParam('beneficiaries,forms')).toEqual(['beneficiaries', 'forms']);
    expect(parseTypesParam(' documents , junk ')).toEqual(['documents']);
  });
});

describe('selectProviders', () => {
  it('returns all providers when types is null', () => {
    expect(selectProviders(null)).toHaveLength(SEARCH_PROVIDERS.length);
  });
  it('filters to the requested types', () => {
    const picked = selectProviders(['forms']);
    expect(picked.map((p) => p.type)).toEqual(['forms']);
  });
});
