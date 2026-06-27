// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The hook compares the bundle version against whatever the server reports, so
// both are mocked at the module boundary to keep the test deterministic.
vi.mock('@/lib/api/version', () => ({
  BUNDLE_VERSION: '1.0.0',
  getServerVersion: vi.fn(),
}));

import { getServerVersion } from '@/lib/api/version';
import { useVersionStatus } from './useVersionStatus';

const getServerVersionMock = vi.mocked(getServerVersion);

beforeEach(() => {
  getServerVersionMock.mockReset();
});

afterEach(() => {
  // Unmount any mounted hook so its window `focus` listener does not leak into
  // the next test (which would inflate the shared mock's call count).
  cleanup();
  vi.restoreAllMocks();
});

describe('useVersionStatus', () => {
  it('reports no update when the server matches the bundle', async () => {
    getServerVersionMock.mockResolvedValue('1.0.0');

    const { result } = renderHook(() => useVersionStatus());

    await waitFor(() => expect(result.current.serverVersion).toBe('1.0.0'));
    expect(result.current.bundleVersion).toBe('1.0.0');
    expect(result.current.updateAvailable).toBe(false);
  });

  it('flags an update when the server reports a newer version', async () => {
    getServerVersionMock.mockResolvedValue('1.1.0');

    const { result } = renderHook(() => useVersionStatus());

    await waitFor(() => expect(result.current.updateAvailable).toBe(true));
    expect(result.current.serverVersion).toBe('1.1.0');
  });

  it('does not flag an update while the server version is unknown', async () => {
    getServerVersionMock.mockResolvedValue(null);

    const { result } = renderHook(() => useVersionStatus());

    await waitFor(() => expect(getServerVersionMock).toHaveBeenCalled());
    expect(result.current.serverVersion).toBeNull();
    expect(result.current.updateAvailable).toBe(false);
  });

  it('re-checks the server version on window focus', async () => {
    getServerVersionMock.mockResolvedValue('1.0.0');

    renderHook(() => useVersionStatus());

    await waitFor(() => expect(getServerVersionMock).toHaveBeenCalledTimes(1));

    window.dispatchEvent(new Event('focus'));

    await waitFor(() => expect(getServerVersionMock).toHaveBeenCalledTimes(2));
  });
});
