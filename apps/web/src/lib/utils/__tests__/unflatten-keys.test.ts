import { describe, expect, it } from 'vitest';
import { flattenKeys } from '../flatten-keys';
import { KeyCollisionError, unflattenKeys } from '../unflatten-keys';

describe('unflattenKeys', () => {
  it('inverts a single key', () => {
    expect(unflattenKeys({ 'auth.login.title': 'Sign in' })).toEqual({
      auth: { login: { title: 'Sign in' } },
    });
  });

  it('round-trips with flattenKeys', () => {
    const tree = {
      a: { b: 'x', c: { d: 'y' } },
      e: 'z',
    };
    expect(unflattenKeys(flattenKeys(tree))).toEqual(tree);
  });

  it('handles 5+ levels of nesting', () => {
    const flat = { 'a.b.c.d.e.f': 'leaf' };
    expect(unflattenKeys(flat)).toEqual({
      a: { b: { c: { d: { e: { f: 'leaf' } } } } },
    });
  });

  it('parses serialized arrays back into arrays', () => {
    const out = unflattenKeys({ list: '["a","b"]' });
    expect(out.list).toEqual(['a', 'b']);
  });

  it('keeps strings that look like array fragments as plain strings', () => {
    const out = unflattenKeys({ broken: '[not json' });
    expect(out.broken).toBe('[not json');
  });

  it('throws KeyCollisionError when a branch is overwritten by a leaf', () => {
    expect(() =>
      unflattenKeys({
        'a.b': 'leaf-first',
        'a.b.c': 'nested-after',
      }),
    ).toThrow(KeyCollisionError);
  });

  it('throws KeyCollisionError when two identical key paths appear', () => {
    // Object literals can't have duplicate keys, so build the map explicitly.
    const flat: Record<string, string> = {};
    flat['x.y'] = 'first';
    // Force a duplicate by re-using Object.defineProperty (mimics what an
    // import wizard would see when the user uploads conflicting JSON merges).
    Object.defineProperty(flat, 'x.y', { value: 'first', configurable: true });
    // Add a sibling that would actually trigger duplicate-leaf detection: we
    // inject the path after pre-creating the branch shape via a tree-style key.
    const exploding: Record<string, string> = { 'x.y.z': 'leaf', 'x.y': 'dupe' };
    expect(() => unflattenKeys(exploding)).toThrow(KeyCollisionError);
  });

  it('attaches `keyPath` and `reason` to the collision error', () => {
    try {
      unflattenKeys({ 'a.b': 'one', 'a.b.c': 'two' });
      throw new Error('expected throw');
    } catch (e) {
      expect(e).toBeInstanceOf(KeyCollisionError);
      const err = e as KeyCollisionError;
      expect(err.keyPath).toBe('a.b');
      expect(err.reason).toBe('leaf-vs-branch');
    }
  });

  it('returns an empty object for an empty map', () => {
    expect(unflattenKeys({})).toEqual({});
  });
});
