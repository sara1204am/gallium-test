// dirtyStore — global unsaved-changes registry reducer tests.
import { beforeEach, describe, expect, it } from 'vitest';
import { useDirtyStore } from './dirtyStore';

describe('dirtyStore', () => {
  beforeEach(() => useDirtyStore.setState({ dirtyKeys: new Set<string>() }));

  it('tracks a dirty key and drops it when clean', () => {
    useDirtyStore.getState().setDirty('a', true);
    expect(useDirtyStore.getState().dirtyKeys.has('a')).toBe(true);

    useDirtyStore.getState().setDirty('a', false);
    expect(useDirtyStore.getState().dirtyKeys.has('a')).toBe(false);
  });

  it('emits a NEW Set on every mutation (referential change for selectors)', () => {
    const before = useDirtyStore.getState().dirtyKeys;
    useDirtyStore.getState().setDirty('a', true);
    expect(useDirtyStore.getState().dirtyKeys).not.toBe(before);
  });

  it('reports unsaved changes only while at least one key is dirty', () => {
    expect(useDirtyStore.getState().dirtyKeys.size > 0).toBe(false);
    useDirtyStore.getState().setDirty('x', true);
    useDirtyStore.getState().setDirty('y', true);
    expect(useDirtyStore.getState().dirtyKeys.size > 0).toBe(true);

    useDirtyStore.getState().clearDirty('x');
    expect(useDirtyStore.getState().dirtyKeys.size > 0).toBe(true);
    useDirtyStore.getState().clearDirty('y');
    expect(useDirtyStore.getState().dirtyKeys.size > 0).toBe(false);
  });
});
