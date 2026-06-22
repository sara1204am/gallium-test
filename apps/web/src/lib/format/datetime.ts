// Deterministic date / number formatting — identical output on server and client.
//
// Runtime `toLocale*` methods read the host's locale and timezone, so SSR (Node,
// usually UTC) and the client (the user's machine) disagree and React reports a
// hydration mismatch. These helpers instead read NUMERIC parts (via
// `Intl.DateTimeFormat(..., hour12:false, 2-digit)` which is ICU-stable — no
// localized month/AM-PM names) for the configured timezone, then assemble the
// string by hand. The order/clock/timezone come from the app-global
// `datetime-config` (a system setting), the same value on server and client, so
// output stays byte-identical. Defaults (long / 24h / UTC) reproduce the prior
// behavior.
import { getDateTimeConfig, type DateFormat, type DateTimeConfig, type TimeFormat } from './datetime-config';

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

interface Parts {
  year: string;
  month: number;
  day: number;
  hour: string;
  minute: string;
  second: string;
}

/** Numeric date/time parts for `d` in `timeZone` (ICU-stable, no localized names). */
function tzParts(d: Date, timeZone: string): Parts {
  const got = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const p: Record<string, string> = {};
  for (const part of got) {
    if (part.type !== 'literal') p[part.type] = part.value;
  }
  return {
    year: p.year ?? '0000',
    month: Number(p.month ?? '1'),
    day: Number(p.day ?? '1'),
    // Some ICU builds emit '24' for midnight under hour12:false — normalize.
    hour: p.hour === '24' ? '00' : (p.hour ?? '00'),
    minute: p.minute ?? '00',
    second: p.second ?? '00',
  };
}

function dateStr(p: Parts, fmt: DateFormat): string {
  const dd = pad2(p.day);
  const mm = pad2(p.month);
  switch (fmt) {
    case 'dmy':
      return `${dd}/${mm}/${p.year}`;
    case 'mdy':
      return `${mm}/${dd}/${p.year}`;
    case 'iso':
      return `${p.year}-${mm}-${dd}`;
    default:
      return `${dd} ${MONTHS[p.month - 1]} ${p.year}`;
  }
}

function timeStr(p: Parts, fmt: TimeFormat, withSeconds: boolean): string {
  if (fmt === '12h') {
    const h = Number(p.hour);
    const h12 = h % 12 || 12;
    const ap = h < 12 ? 'AM' : 'PM';
    return withSeconds
      ? `${pad2(h12)}:${p.minute}:${p.second} ${ap}`
      : `${pad2(h12)}:${p.minute} ${ap}`;
  }
  return withSeconds ? `${p.hour}:${p.minute}:${p.second}` : `${p.hour}:${p.minute}`;
}

/** Date only, e.g. `02 Jun 2026` (default long/UTC). Returns `—` for empty/invalid. */
export function formatDate(value: DateInput): string {
  const d = toDate(value);
  if (!d) return '—';
  const { dateFormat, timeZone } = getDateTimeConfig();
  return dateStr(tzParts(d, timeZone), dateFormat);
}

/** Date + time (no seconds), e.g. `02 Jun 2026, 14:30`. Returns `—` for empty/invalid. */
export function formatDateTime(value: DateInput): string {
  const d = toDate(value);
  if (!d) return '—';
  const { dateFormat, timeFormat, timeZone } = getDateTimeConfig();
  const p = tzParts(d, timeZone);
  return `${dateStr(p, dateFormat)}, ${timeStr(p, timeFormat, false)}`;
}

/** Time with seconds, e.g. `14:30:05`. Returns `—` for empty/invalid. */
export function formatTime(value: DateInput): string {
  const d = toDate(value);
  if (!d) return '—';
  const { timeFormat, timeZone } = getDateTimeConfig();
  return timeStr(tzParts(d, timeZone), timeFormat, true);
}

/** Format a value with an EXPLICIT config — for the settings live preview.
 *  Returns `—` for empty input and `?` for an invalid timezone. */
export function previewDateTime(value: DateInput, config: DateTimeConfig): string {
  const d = toDate(value);
  if (!d) return '—';
  try {
    const p = tzParts(d, config.timeZone);
    return `${dateStr(p, config.dateFormat)} · ${timeStr(p, config.timeFormat, true)}`;
  } catch {
    return '?';
  }
}

/** `1,234` — integer with thousands separators, locale-independent. */
export function formatCount(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '0';
  const neg = value < 0;
  const digits = String(Math.trunc(Math.abs(value)));
  return (neg ? '-' : '') + digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}
