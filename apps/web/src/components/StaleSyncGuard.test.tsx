// @vitest-environment jsdom
/**
 * `<StaleSyncGuard />` — stale-data forced re-sync, gated on unsaved changes.
 *
 *  1. Renders nothing when the syncRequired flag is clear.
 *  2. syncRequired + unsaved changes → stage-A warning, re-sync BLOCKED.
 *  3. "Review my changes" defers the warning (still no re-sync while dirty).
 *  4. syncRequired + clean → stage-B refresh modal runs resync() + clears flag.
 *  5. Resolving the unsaved changes advances stage A → stage B (re-sync runs).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';

const { resyncMock } = vi.hoisted(() => ({ resyncMock: vi.fn(async () => undefined) }));
vi.mock('@/lib/sync/sync.client', () => ({
  getSyncClient: () => ({ resync: resyncMock }),
}));

import { StaleSyncGuard } from './StaleSyncGuard';
import { useDirtyStore } from '@/store/dirtyStore';
import { useSyncStore } from '@/store/syncStore';
import en from '../../messages/en.json';

function renderGuard() {
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      <StaleSyncGuard />
    </NextIntlClientProvider>,
  );
}

describe('StaleSyncGuard', () => {
  beforeEach(() => {
    useSyncStore.getState().reset();
    useDirtyStore.setState({ dirtyKeys: new Set<string>() });
    resyncMock.mockClear();
  });

  afterEach(() => cleanup());

  it('renders nothing when no re-sync is required', () => {
    renderGuard();
    expect(screen.queryByText('Update required')).toBeNull();
    expect(screen.queryByText('Refreshing your data')).toBeNull();
    expect(resyncMock).not.toHaveBeenCalled();
  });

  it('shows the unsaved-changes warning and BLOCKS the re-sync while dirty', async () => {
    useDirtyStore.getState().setDirty('form-1', true);
    useSyncStore.setState({ syncRequired: true });
    renderGuard();

    expect(await screen.findByText('Update required')).toBeTruthy();
    expect(screen.getByText('Review my changes')).toBeTruthy();
    // Re-sync must not run while there are unsaved changes.
    expect(resyncMock).not.toHaveBeenCalled();
  });

  it('"Review my changes" defers the warning without triggering a re-sync', async () => {
    useDirtyStore.getState().setDirty('form-1', true);
    useSyncStore.setState({ syncRequired: true });
    renderGuard();

    await userEvent.click(await screen.findByText('Review my changes'));

    await waitFor(() => expect(screen.queryByText('Update required')).toBeNull());
    expect(screen.queryByText('Refreshing your data')).toBeNull();
    expect(resyncMock).not.toHaveBeenCalled();
  });

  it('runs the forced re-sync and clears the flag when nothing is dirty', async () => {
    useSyncStore.setState({ syncRequired: true });
    renderGuard();

    expect(await screen.findByText('Refreshing your data')).toBeTruthy();
    await waitFor(() => expect(resyncMock).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(useSyncStore.getState().syncRequired).toBe(false));
  });

  it('advances from the warning to the re-sync once the changes are resolved', async () => {
    useDirtyStore.getState().setDirty('form-1', true);
    useSyncStore.setState({ syncRequired: true });
    renderGuard();

    expect(await screen.findByText('Update required')).toBeTruthy();
    expect(resyncMock).not.toHaveBeenCalled();

    // User saves/discards → the registry clears → guard advances to stage B.
    useDirtyStore.getState().setDirty('form-1', false);

    await waitFor(() => expect(resyncMock).toHaveBeenCalledTimes(1));
  });
});
