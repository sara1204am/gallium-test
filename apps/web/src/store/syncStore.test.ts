// syncStore — reducer tests for the stale-data forced re-sync flag.
import { beforeEach, describe, expect, it } from 'vitest';
import { useSyncStore } from './syncStore';

describe('syncStore — syncRequired flag', () => {
  beforeEach(() => useSyncStore.getState().reset());

  it('defaults syncRequired to false', () => {
    expect(useSyncStore.getState().syncRequired).toBe(false);
  });

  it('sets syncRequired on a sync_required event', () => {
    useSyncStore.getState().applyEvent({ type: 'sync_required' });
    expect(useSyncStore.getState().syncRequired).toBe(true);
  });

  it('clearSyncRequired resets the flag', () => {
    useSyncStore.getState().applyEvent({ type: 'sync_required' });
    useSyncStore.getState().clearSyncRequired();
    expect(useSyncStore.getState().syncRequired).toBe(false);
  });

  it('reset() clears syncRequired alongside the rest of the state', () => {
    useSyncStore.getState().applyEvent({ type: 'sync_required' });
    useSyncStore.getState().reset();
    expect(useSyncStore.getState().syncRequired).toBe(false);
  });
});
