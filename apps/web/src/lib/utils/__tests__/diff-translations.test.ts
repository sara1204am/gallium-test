import { describe, expect, it } from 'vitest';
import { diffTranslations } from '../diff-translations';

describe('diffTranslations', () => {
  it('detects added keys', () => {
    const out = diffTranslations({}, { 'a.b': 'x' });
    expect(out.added).toEqual(['a.b']);
    expect(out.removed).toEqual([]);
    expect(out.modified).toEqual([]);
    expect(out.unchanged).toEqual([]);
  });

  it('detects removed keys', () => {
    const out = diffTranslations({ 'a.b': 'x' }, {});
    expect(out.removed).toEqual(['a.b']);
    expect(out.added).toEqual([]);
  });

  it('detects modified keys with from/to values', () => {
    const out = diffTranslations({ 'a.b': 'old' }, { 'a.b': 'new' });
    expect(out.modified).toEqual([{ key: 'a.b', from: 'old', to: 'new' }]);
    expect(out.added).toEqual([]);
    expect(out.removed).toEqual([]);
    expect(out.unchanged).toEqual([]);
  });

  it('detects unchanged keys', () => {
    const out = diffTranslations({ 'a.b': 'same' }, { 'a.b': 'same' });
    expect(out.unchanged).toEqual(['a.b']);
    expect(out.modified).toEqual([]);
  });

  it('produces a stable alphabetical ordering', () => {
    const prev = { 'z.k': '1', 'a.k': '2', 'm.k': '3' };
    const next = { 'z.k': '1!', 'a.k': '2!', 'm.k': '3!' };
    const out = diffTranslations(prev, next);
    expect(out.modified.map((m) => m.key)).toEqual(['a.k', 'm.k', 'z.k']);
  });

  it('combines added + removed + modified + unchanged in a single diff', () => {
    const prev = {
      'app.title': 'Old',
      'app.tagline': 'Stays',
      'legacy.key': 'gone',
    };
    const next = {
      'app.title': 'New',
      'app.tagline': 'Stays',
      'feature.flag': 'added',
    };
    const out = diffTranslations(prev, next);
    expect(out.added).toEqual(['feature.flag']);
    expect(out.removed).toEqual(['legacy.key']);
    expect(out.modified).toEqual([{ key: 'app.title', from: 'Old', to: 'New' }]);
    expect(out.unchanged).toEqual(['app.tagline']);
  });

  it('handles empty inputs', () => {
    const out = diffTranslations({}, {});
    expect(out).toEqual({ added: [], removed: [], modified: [], unchanged: [] });
  });

  it('handles a complete replacement (everything removed, everything added)', () => {
    const prev = { a: '1', b: '2' };
    const next = { c: '3', d: '4' };
    const out = diffTranslations(prev, next);
    expect(out.added).toEqual(['c', 'd']);
    expect(out.removed).toEqual(['a', 'b']);
    expect(out.modified).toEqual([]);
  });
});
