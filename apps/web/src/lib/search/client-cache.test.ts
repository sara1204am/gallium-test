import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClientSearchCache } from './client-cache';

describe('ClientSearchCache', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('stores and returns values by key', () => {
    const cache = new ClientSearchCache<number>();
    cache.set('a', 1);
    expect(cache.get('a')).toBe(1);
    expect(cache.get('missing')).toBeUndefined();
  });

  it('expires entries after the TTL', () => {
    const cache = new ClientSearchCache<number>(20, 1000);
    cache.set('a', 1);
    vi.advanceTimersByTime(999);
    expect(cache.get('a')).toBe(1);
    vi.advanceTimersByTime(2);
    expect(cache.get('a')).toBeUndefined();
  });

  it('evicts the least-recently-used entry past capacity', () => {
    const cache = new ClientSearchCache<number>(2, 10_000);
    cache.set('a', 1);
    cache.set('b', 2);
    // touch 'a' so 'b' becomes least-recently-used
    expect(cache.get('a')).toBe(1);
    cache.set('c', 3);
    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('a')).toBe(1);
    expect(cache.get('c')).toBe(3);
  });

  it('clear() drops everything', () => {
    const cache = new ClientSearchCache<number>();
    cache.set('a', 1);
    cache.clear();
    expect(cache.get('a')).toBeUndefined();
  });
});
