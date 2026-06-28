import { describe, expect, it } from 'vitest';
import { diffTranslations } from './diff-translations';

describe('diffTranslations', () => {
  it('classifies added, removed, modified and unchanged keys', () => {
    const prev = { keep: 'same', change: 'old', gone: 'bye' };
    const next = { keep: 'same', change: 'new', fresh: 'hi' };
    const d = diffTranslations(prev, next);
    expect(d.added).toEqual(['fresh']);
    expect(d.removed).toEqual(['gone']);
    expect(d.unchanged).toEqual(['keep']);
    expect(d.modified).toEqual([{ key: 'change', from: 'old', to: 'new' }]);
  });

  it('returns empty buckets for identical maps', () => {
    const d = diffTranslations({ a: '1' }, { a: '1' });
    expect(d).toEqual({ added: [], removed: [], modified: [], unchanged: ['a'] });
  });

  it('sorts added/removed/unchanged alphabetically', () => {
    const d = diffTranslations({ z: '1', a: '1' }, { b: '1', a: '2' });
    expect(d.added).toEqual(['b']);
    expect(d.removed).toEqual(['z']);
    expect(d.modified).toEqual([{ key: 'a', from: '1', to: '2' }]);
  });

  it('sorts modified entries by key', () => {
    const prev = { c: '1', a: '1' };
    const next = { c: '2', a: '2' };
    const d = diffTranslations(prev, next);
    expect(d.modified.map((m) => m.key)).toEqual(['a', 'c']);
  });

  it('handles two empty maps', () => {
    expect(diffTranslations({}, {})).toEqual({ added: [], removed: [], modified: [], unchanged: [] });
  });
});
