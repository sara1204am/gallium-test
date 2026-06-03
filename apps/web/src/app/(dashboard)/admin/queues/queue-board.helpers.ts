/**
 * Pure helpers for the Job Queues Board. Co-located with the client component
 * (`./queue-board-client.tsx`) but extracted so they can be unit-tested without
 * React, the DOM, or next-intl in scope.
 *
 * Keep this file dependency-free: no `import 'react'`, no `import 'next-intl'`,
 * no Node-only modules. The component layer wraps these in JSX/CSS.
 */

export type QueueStatusKey =
  | 'active'
  | 'waiting'
  | 'delayed'
  | 'paused'
  | 'completed'
  | 'failed';

export interface QueueStat {
  name: string;
  waiting: number;
  active: number;
  completed: number;
  failed: number;
  delayed: number;
  paused: number;
}

export interface QueueData {
  queues: QueueStat[];
  ts: string;
}

export const REFRESH_INTERVAL_MS = 10_000;
export const COUNTDOWN_TICK_MS = 1_000;
export const REFRESH_INTERVAL_S = REFRESH_INTERVAL_MS / 1000;

export interface StatusMeta {
  key: QueueStatusKey;
  /** CSS custom property name (without the `var()` wrapper) for the colour. */
  token: `--queue-${QueueStatusKey}`;
  /** Order in which status columns appear in the table/cards. */
  order: number;
}

export const STATUS_META: ReadonlyArray<StatusMeta> = [
  { key: 'active', token: '--queue-active', order: 0 },
  { key: 'waiting', token: '--queue-waiting', order: 1 },
  { key: 'delayed', token: '--queue-delayed', order: 2 },
  { key: 'paused', token: '--queue-paused', order: 3 },
  { key: 'completed', token: '--queue-completed', order: 4 },
  { key: 'failed', token: '--queue-failed', order: 5 },
] as const;

export const STATUS_ORDER: ReadonlyArray<QueueStatusKey> = STATUS_META
  .slice()
  .sort((a, b) => a.order - b.order)
  .map((m) => m.key);

/** Number of cells per row in the table (status columns + 1 for the queue name). */
export const TABLE_COLS = STATUS_META.length + 1;

/**
 * Format a count for display. Uses locale-aware grouping (e.g. 184,213) so
 * counters stay readable at the magnitudes the BullMQ `completed` column
 * reaches after a few days of operation. Centralised so the rule lives in
 * one place if we ever switch to compact notation (e.g. `1.2k`).
 */
export function fmtNum(n: number): string {
  if (!Number.isFinite(n)) return '0';
  return n.toLocaleString('en-US');
}

/** Sum a single status field across all queues. */
function sumStatus(queues: ReadonlyArray<QueueStat>, key: QueueStatusKey): number {
  let s = 0;
  for (const q of queues) s += q[key];
  return s;
}

export interface Totals {
  totalActive: number;
  totalFailed: number;
}

export function computeTotals(queues: ReadonlyArray<QueueStat>): Totals {
  return {
    totalActive: sumStatus(queues, 'active'),
    totalFailed: sumStatus(queues, 'failed'),
  };
}

/** Resolve the CSS colour token used for the Failed chip (red on >0, green on 0). */
export function failedChipColor(totalFailed: number): '--queue-failed' | '--queue-success-soft' {
  return totalFailed > 0 ? '--queue-failed' : '--queue-success-soft';
}

/**
 * Pick the cell CSS class for a queue/status pair.
 *
 * - `cell-failed-pos` (font-weight 600) wins when the status is `failed` and
 *   the value is positive.
 * - `cell-pos` (font-weight 500, status colour) when the value is positive.
 * - `cell-zero` (`--color-muted`, font-weight 500) when the value is zero.
 */
export type CellClass =
  | 'cellZero'
  | 'cellPos'
  | 'cellFailedPos';

export function cellClassFor(status: QueueStatusKey, value: number): CellClass {
  if (value <= 0) return 'cellZero';
  if (status === 'failed') return 'cellFailedPos';
  return 'cellPos';
}

/**
 * True if the value should render the status colour. Equivalent to
 * `cellClassFor(s, v) !== 'cellZero'`; kept as a named helper for clarity
 * in JSX (`v > 0 ? 'var(--queue-…)' : 'var(--color-muted)'`).
 */
export function shouldColor(status: QueueStatusKey, value: number): boolean {
  return cellClassFor(status, value) !== 'cellZero';
}

/**
 * True if the dot indicating "processing" should render for this queue
 * (i.e. it has at least one active job).
 */
export function isQueueProcessing(q: QueueStat): boolean {
  return q.active > 0;
}

/** Type of error to render. */
export type ErrorKind = 'denied' | 'http' | 'network';

/**
 * Map an HTTP status to an error kind. `403` is "denied"; any other
 * non-OK status is "http"; missing/aborted responses are "network"
 * (caller decides — this helper only inspects the status when present).
 */
export function errorKindFromStatus(status: number | null | undefined): ErrorKind {
  if (status === 403) return 'denied';
  if (typeof status === 'number' && status > 0) return 'http';
  return 'network';
}

/**
 * Decrement a countdown, clamped to 0. Pure; does not read time.
 */
export function tickCountdown(n: number): number {
  return n > 0 ? n - 1 : 0;
}

/**
 * Format an ISO timestamp into a locale-aware HH:mm:ss string. Pure
 * (returns '—' on invalid input).
 */
export function formatTimestamp(iso: string, locale?: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString(locale);
}
