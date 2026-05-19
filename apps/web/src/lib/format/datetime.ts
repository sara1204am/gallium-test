// Deterministic date / number formatting — identical output on server and client.
//
// Runtime `toLocale*` methods read the host's locale and timezone. The Node
// server (typically UTC) and the browser (the user's local timezone) disagree,
// so values formatted during SSR differ from the first client render and React
// reports a hydration mismatch. These helpers format from UTC parts with fixed
// labels, so SSR and client always produce byte-identical strings.

const MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
] as const;

type DateInput = string | number | Date | null | undefined;

function toDate(value: DateInput): Date | null {
  if (value === null || value === undefined || value === '') return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** `02 Jun 2026` — date only, UTC. Returns `—` for empty/invalid input. */
export function formatDate(value: DateInput): string {
  const d = toDate(value);
  if (!d) return '—';
  return `${pad2(d.getUTCDate())} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** `02 Jun 2026, 14:30` — date + 24h time, UTC. Returns `—` for empty/invalid input. */
export function formatDateTime(value: DateInput): string {
  const d = toDate(value);
  if (!d) return '—';
  return `${formatDate(d)}, ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
}

/** `14:30:05` — 24h time, UTC. Returns `—` for empty/invalid input. */
export function formatTime(value: DateInput): string {
  const d = toDate(value);
  if (!d) return '—';
  return `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`;
}

/** `1,234` — integer with thousands separators, locale-independent. */
export function formatCount(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '0';
  const neg = value < 0;
  const digits = String(Math.trunc(Math.abs(value)));
  return (neg ? '-' : '') + digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}
