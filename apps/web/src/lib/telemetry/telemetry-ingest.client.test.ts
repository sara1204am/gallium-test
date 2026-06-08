// @vitest-environment jsdom
//
// TELE-002 — telemetry client (batched, opt-in, rate-limited).
//
// `pnpm --filter @ga10/web test telemetry-ingest` matches this file. Covers:
//   - opt-in gate (no-op until enabled),
//   - flush on the 20th buffered event,
//   - 100 events/min rate limit (the 101st is dropped with a console.warn).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BATCH_SIZE,
  RATE_LIMIT,
  __resetTelemetryForTests,
  flush,
  setTelemetryOptIn,
  track,
} from './client';

describe('telemetry client (TELE-002)', () => {
  beforeEach(() => {
    __resetTelemetryForTests();
    localStorage.clear();
    vi.restoreAllMocks();
  });
  afterEach(() => {
    __resetTelemetryForTests();
    localStorage.clear();
  });

  it('is a no-op until the user opts in', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null));
    for (let i = 0; i < BATCH_SIZE; i++) track({ event: 'sync_op_applied' });
    await flush();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('flushes via POST /api/telemetry/sync when the 20th event is tracked', async () => {
    setTelemetryOptIn(true);
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null));

    for (let i = 0; i < BATCH_SIZE; i++) track({ event: 'sync_op_applied' });
    // The 20th track() triggers an async flush — let microtasks settle.
    await Promise.resolve();
    await Promise.resolve();

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/telemetry/sync');
    expect(init.method).toBe('POST');
    const body = JSON.parse(init.body as string) as Array<{ event: string; occurredAt: string }>;
    expect(body).toHaveLength(BATCH_SIZE);
    const first = body[0];
    expect(first?.event).toBe('sync_op_applied');
    expect(typeof first?.occurredAt).toBe('string');
  });

  it('drops the 101st event in a window with a console.warn', () => {
    setTelemetryOptIn(true);
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    // Exactly RATE_LIMIT events are accepted; the next is dropped.
    for (let i = 0; i < RATE_LIMIT; i++) track({ event: 'sync_op_applied' });
    expect(warn).not.toHaveBeenCalled();

    track({ event: 'sync_op_applied' });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain('rate limit');
  });
});
