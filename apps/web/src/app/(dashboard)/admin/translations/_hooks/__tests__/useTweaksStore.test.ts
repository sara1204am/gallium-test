import { describe, it, expect } from 'vitest';
import { useTweaksStore } from '../useTweaksStore';

describe('useTweaksStore', () => {
  it('has a values key with accent, density, defaultView, collapsed', () => {
    const { values } = useTweaksStore.getState();
    expect(values).toHaveProperty('accent');
    expect(values).toHaveProperty('density');
    expect(values).toHaveProperty('defaultView');
    expect(values).toHaveProperty('collapsed');
  });

  it('set is a function', () => {
    expect(typeof useTweaksStore.getState().set).toBe('function');
  });

  it('reset is a function', () => {
    expect(typeof useTweaksStore.getState().reset).toBe('function');
  });
});
