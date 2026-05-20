// @vitest-environment jsdom
/**
 * `useNotificationSocket` — dedicated WS subscriber for the bell badge.
 *
 * Covers:
 *  1. Forwards `notification:new` payloads to the callback.
 *  2. Ignores unrelated events.
 *  3. Schedules retries with exponential backoff after a close.
 *  4. Switches to `'fallback'` after the 3rd unsuccessful retry.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';

import { useNotificationSocket } from './useNotificationSocket';

type Listener<E> = (event: E) => void;

class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  url: string;
  onopen: Listener<Event> | null = null;
  onclose: Listener<CloseEvent> | null = null;
  onerror: Listener<Event> | null = null;
  onmessage: Listener<MessageEvent> | null = null;
  close = vi.fn();

  constructor(url: string) {
    this.url = url;
    FakeWebSocket.instances.push(this);
  }

  triggerOpen() {
    this.onopen?.(new Event('open'));
  }

  triggerMessage(data: unknown) {
    this.onmessage?.({ data: JSON.stringify(data) } as MessageEvent);
  }

  triggerClose() {
    this.onclose?.({} as CloseEvent);
  }
}

beforeEach(() => {
  FakeWebSocket.instances = [];
  vi.stubGlobal('WebSocket', FakeWebSocket as unknown as typeof WebSocket);
  vi.stubEnv('NEXT_PUBLIC_WS_URL', 'ws://example.test/ws');
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('useNotificationSocket', () => {
  function lastWs(): FakeWebSocket {
    const ws = FakeWebSocket.instances.at(-1);
    if (!ws) throw new Error('no fake WebSocket was constructed');
    return ws;
  }

  it('invokes onNotification when a notification:new event arrives', () => {
    const onNotification = vi.fn();
    renderHook(() => useNotificationSocket({ onNotification }));

    const ws = lastWs();
    act(() => {
      ws.triggerOpen();
      ws.triggerMessage({ event: 'notification:new', payload: { id: 'n1', title: 'Hi', level: 'info' } });
    });

    expect(onNotification).toHaveBeenCalledTimes(1);
    expect(onNotification).toHaveBeenCalledWith({ id: 'n1', title: 'Hi', level: 'info' });
  });

  it('ignores unrelated events', () => {
    const onNotification = vi.fn();
    renderHook(() => useNotificationSocket({ onNotification }));

    const ws = lastWs();
    act(() => {
      ws.triggerOpen();
      ws.triggerMessage({ event: 'job:progress', payload: { progress: 50 } });
    });

    expect(onNotification).not.toHaveBeenCalled();
  });

  it('reconnects with exponential backoff after a close', () => {
    renderHook(() => useNotificationSocket());

    act(() => lastWs().triggerClose());

    // 1st retry at 1000 ms — still nothing yet at 999 ms
    act(() => { vi.advanceTimersByTime(999); });
    expect(FakeWebSocket.instances).toHaveLength(1);

    act(() => { vi.advanceTimersByTime(1); });
    expect(FakeWebSocket.instances).toHaveLength(2);

    // 2nd retry at +2000 ms
    act(() => lastWs().triggerClose());
    act(() => { vi.advanceTimersByTime(2_000); });
    expect(FakeWebSocket.instances).toHaveLength(3);

    // 3rd (and final) retry at +4000 ms
    act(() => lastWs().triggerClose());
    act(() => { vi.advanceTimersByTime(4_000); });
    expect(FakeWebSocket.instances).toHaveLength(4);
  });

  it('switches to fallback after MAX_RETRIES exhausted', () => {
    const onStatusChange = vi.fn();
    renderHook(() => useNotificationSocket({ onStatusChange }));

    // Drive through 3 close→reconnect cycles, then the 4th close hits the cap.
    act(() => lastWs().triggerClose());
    act(() => { vi.advanceTimersByTime(1_000); });
    act(() => lastWs().triggerClose());
    act(() => { vi.advanceTimersByTime(2_000); });
    act(() => lastWs().triggerClose());
    act(() => { vi.advanceTimersByTime(4_000); });
    // After the 4th close, retryCount has reached MAX_RETRIES → fallback.
    act(() => lastWs().triggerClose());

    const statuses = onStatusChange.mock.calls.map((c) => c[0]);
    expect(statuses).toContain('fallback');
  });
});
