import { describe, it, expect, beforeEach } from 'vitest';
import { useRecentlyEdited } from '../useRecentlyEdited';

describe('useRecentlyEdited', () => {
  beforeEach(() => {
    useRecentlyEdited.getState().clear();
  });

  it('pushes an item', () => {
    useRecentlyEdited.getState().push({ id: '1', keyPath: 'foo.bar', status: 'DRAFT' });
    expect(useRecentlyEdited.getState().items).toHaveLength(1);
    expect(useRecentlyEdited.getState().items[0]!.keyPath).toBe('foo.bar');
  });

  it('deduplicates by id (replaces position)', () => {
    useRecentlyEdited.getState().push({ id: '1', keyPath: 'foo.bar', status: 'DRAFT' });
    useRecentlyEdited.getState().push({ id: '2', keyPath: 'baz.qux', status: 'DRAFT' });
    useRecentlyEdited.getState().push({ id: '1', keyPath: 'foo.bar.updated', status: 'PUBLISHED' });
    expect(useRecentlyEdited.getState().items).toHaveLength(2);
    expect(useRecentlyEdited.getState().items[0]!.keyPath).toBe('foo.bar.updated');
  });

  it('caps at 8 items (FIFO)', () => {
    for (let i = 0; i < 10; i++) {
      useRecentlyEdited.getState().push({ id: `id-${i}`, keyPath: `key.${i}`, status: 'DRAFT' });
    }
    expect(useRecentlyEdited.getState().items).toHaveLength(8);
    expect(useRecentlyEdited.getState().items.map((i) => i.keyPath)).toEqual([
      'key.9', 'key.8', 'key.7', 'key.6', 'key.5', 'key.4', 'key.3', 'key.2',
    ]);
  });

  it('clears all items', () => {
    useRecentlyEdited.getState().push({ id: '1', keyPath: 'a', status: 'DRAFT' });
    useRecentlyEdited.getState().push({ id: '2', keyPath: 'b', status: 'DRAFT' });
    useRecentlyEdited.getState().clear();
    expect(useRecentlyEdited.getState().items).toEqual([]);
  });
});
