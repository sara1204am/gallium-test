import { describe, expect, it } from 'vitest';
import { flattenKeys } from '../flatten-keys';

describe('flattenKeys', () => {
  it('flattens a simple nested object', () => {
    const out = flattenKeys({ auth: { login: { title: 'Sign in' } } });
    expect(out).toEqual({ 'auth.login.title': 'Sign in' });
  });

  it('flattens multiple sibling branches', () => {
    const out = flattenKeys({
      a: { b: 'x', c: 'y' },
      d: 'z',
    });
    expect(out).toEqual({ 'a.b': 'x', 'a.c': 'y', d: 'z' });
  });

  it('preserves ICU plural strings verbatim', () => {
    const icu = '{count, plural, one {# key} other {# keys}}';
    const out = flattenKeys({ pluralized: { count: icu } });
    expect(out['pluralized.count']).toBe(icu);
  });

  it('treats arrays as a single leaf (JSON-stringified)', () => {
    const out = flattenKeys({ list: ['a', 'b'] });
    expect(out.list).toBe('["a","b"]');
    // The recursive walker MUST NOT descend into array indices.
    expect(out['list.0']).toBeUndefined();
    expect(out['list.1']).toBeUndefined();
  });

  it('skips null and undefined values (no leaf written)', () => {
    const tree = {
      keep: 'yes',
      // Cast through unknown so we can verify graceful handling of bad data.
      droppedNull: null as unknown as string,
      droppedUndef: undefined as unknown as string,
    };
    const out = flattenKeys(tree);
    expect(out).toEqual({ keep: 'yes' });
  });

  it('flattens 5+ deeply nested levels', () => {
    const out = flattenKeys({ a: { b: { c: { d: { e: 'leaf' } } } } });
    expect(out).toEqual({ 'a.b.c.d.e': 'leaf' });
  });

  it('respects a non-empty prefix', () => {
    const out = flattenKeys({ child: 'v' }, 'root');
    expect(out).toEqual({ 'root.child': 'v' });
  });

  it('returns an empty map for an empty tree', () => {
    expect(flattenKeys({})).toEqual({});
  });

  it('preserves empty-string values', () => {
    const out = flattenKeys({ empty: '' });
    expect(out.empty).toBe('');
  });
});
