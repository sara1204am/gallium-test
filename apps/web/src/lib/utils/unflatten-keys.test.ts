import { describe, expect, it } from 'vitest';
import { unflattenKeys, KeyCollisionError } from './unflatten-keys';

describe('unflattenKeys', () => {
  it('nests dot-notation keys', () => {
    expect(unflattenKeys({ 'auth.login.title': 'Sign in' })).toEqual({
      auth: { login: { title: 'Sign in' } },
    });
  });

  it('merges sibling leaves under a shared branch', () => {
    expect(unflattenKeys({ 'a.b': '1', 'a.c': '2' })).toEqual({ a: { b: '1', c: '2' } });
  });

  it('keeps top-level (no dot) keys flat', () => {
    expect(unflattenKeys({ hello: 'world' })).toEqual({ hello: 'world' });
  });

  it('parses serialized string arrays back into arrays', () => {
    expect(unflattenKeys({ 'a.items': '["x","y"]' })).toEqual({ a: { items: ['x', 'y'] } });
  });

  it('leaves a bracket value that is not a string array as-is', () => {
    expect(unflattenKeys({ k: '[1,2]' })).toEqual({ k: '[1,2]' });
    expect(unflattenKeys({ k: '[broken' })).toEqual({ k: '[broken' });
  });

  it('does not treat non-bracket values as arrays', () => {
    expect(unflattenKeys({ k: 'plain' })).toEqual({ k: 'plain' });
  });

  it('throws leaf-vs-branch when a leaf already occupies a branch path', () => {
    try {
      unflattenKeys({ a: 'leaf', 'a.b': 'x' });
      throw new Error('expected throw');
    } catch (e) {
      expect(e).toBeInstanceOf(KeyCollisionError);
      expect((e as KeyCollisionError).reason).toBe('leaf-vs-branch');
      expect((e as KeyCollisionError).keyPath).toBe('a');
    }
  });

  it('throws leaf-vs-branch when a branch already occupies a leaf path', () => {
    try {
      unflattenKeys({ 'a.b': 'x', a: 'leaf' });
      throw new Error('expected throw');
    } catch (e) {
      expect(e).toBeInstanceOf(KeyCollisionError);
      expect((e as KeyCollisionError).reason).toBe('leaf-vs-branch');
    }
  });

  it('throws when a deeper key path tries to nest under an existing leaf', () => {
    // 'p.q' parks a leaf at q; 'p.q.r' then tries to nest under it.
    expect(() => unflattenKeys({ 'p.q': '1', 'p.q.r': '2' })).toThrow(KeyCollisionError);
  });

  it('returns an empty object for empty input', () => {
    expect(unflattenKeys({})).toEqual({});
  });
});
