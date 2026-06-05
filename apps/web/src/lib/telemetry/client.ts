'use client';

// TELE-002 — batched, opt-in sync telemetry client.
//
// Buffers telemetry events and flushes them to POST /api/telemetry/sync either
// when the buffer reaches BATCH_SIZE (20) or every BATCH_INTERVAL_MS (30s).
// Best-effort: a failed flush is swallowed (telemetry must never break the app).
//
// Two guards:
//   - opt-in: track() is a no-op unless the user has opted in (a `ga10_telemetry`
//     localStorage flag === 'on'). setTelemetryOptIn() toggles it.
//   - client rate limit: at most RATE_LIMIT events/min/client; the (limit+1)th
//     within the window is dropped with a console.warn. The server enforces the
//     same limit per user as defence-in-depth.

export type SyncTelemetryEventName =
  | 'sync_op_applied'
  | 'sync_op_conflict'
  | 'sync_op_dead'
  | 'sync_op_dropped'
  | 'connectivity_transition'
  | 'worker_request_synced';

export interface TelemetryEvent {
  event: SyncTelemetryEventName;
  entityType?: string;
  latencyMs?: number;
  /** Short string detail (e.g. a dropped reason or 'online->offline'). */
  valueStr?: string;
  occurredAt: string; // ISO timestamp; set by track()
}

export const BATCH_SIZE = 20;
export const BATCH_INTERVAL_MS = 30_000;
export const RATE_LIMIT = 100; // events / minute / client
const RATE_WINDOW_MS = 60_000;
const OPT_IN_KEY = 'ga10_telemetry';

let queue: TelemetryEvent[] = [];
let timer: ReturnType<typeof setInterval> | null = null;

// Sliding-window rate-limit bookkeeping.
let windowStart = 0;
let windowCount = 0;

export function isTelemetryEnabled(): boolean {
  if (typeof localStorage === 'undefined') return false;
  return localStorage.getItem(OPT_IN_KEY) === 'on';
}

export function setTelemetryOptIn(optIn: boolean): void {
  if (typeof localStorage === 'undefined') return;
  if (optIn) localStorage.setItem(OPT_IN_KEY, 'on');
  else localStorage.removeItem(OPT_IN_KEY);
}

function withinRateLimit(now: number): boolean {
  if (now - windowStart >= RATE_WINDOW_MS) {
    windowStart = now;
    windowCount = 0;
  }
  if (windowCount >= RATE_LIMIT) return false;
  windowCount += 1;
  return true;
}

/** Buffer one telemetry event (no-op when not opted in or over the rate limit). */
export function track(event: Omit<TelemetryEvent, 'occurredAt'>): void {
  if (!isTelemetryEnabled()) return;
  const now = Date.now();
  if (!withinRateLimit(now)) {
    // biome-ignore lint/suspicious/noConsole: documented rate-limit drop warning (AC).
    console.warn('[telemetry] rate limit reached (100/min) — event dropped');
    return;
  }
  queue.push({ ...event, occurredAt: new Date(now).toISOString() });
  if (queue.length >= BATCH_SIZE) {
    void flush();
  } else if (!timer && typeof setInterval !== 'undefined') {
    timer = setInterval(() => void flush(), BATCH_INTERVAL_MS);
  }
}

/** Send the buffered batch. Best-effort; never throws. */
export async function flush(): Promise<void> {
  if (queue.length === 0) {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    return;
  }
  const batch = queue.splice(0, BATCH_SIZE);
  try {
    await fetch('/api/telemetry/sync', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(batch),
      keepalive: true,
    });
  } catch {
    // swallow — telemetry is best-effort
  }
  if (queue.length === 0 && timer) {
    clearInterval(timer);
    timer = null;
  }
}

/** Test seam: clear the buffer, timer, and rate-limit window. */
export function __resetTelemetryForTests(): void {
  queue = [];
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
  windowStart = 0;
  windowCount = 0;
}
