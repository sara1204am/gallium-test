import { fromZonedTime, toZonedTime } from 'date-fns-tz';

// Timezone-aware "next cron fire" calculator for report subscriptions (finding
// P1-4). The web side has its own client-only preview (`CronBuilder.getNextRuns`)
// that formats display strings in browser-local time; the worker needs a real
// UTC `Date` that honors the subscription's timezone so it can persist
// `ReportSubscription.nextRunAt`. Keep this pure (takes `from` explicitly) so it
// is deterministic and unit-testable.

type FieldSet = number[] | 'any';

const DOW_NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

function nameToNum(token: string, names: string[]): number {
  const idx = names.indexOf(token.trim().toLowerCase().slice(0, 3));
  if (idx >= 0) return idx;
  const n = Number(token);
  return Number.isNaN(n) ? Number.NaN : n;
}

// Parse a single cron field into the explicit set of matching values. An
// unparseable field yields an empty set (matches nothing) so a malformed
// expression fails closed — it never fires — rather than matching everything.
function parseField(field: string, min: number, max: number, names?: string[]): FieldSet {
  if (field === '*' || field === '*/1') return 'any';
  const out = new Set<number>();
  for (const part of field.split(',')) {
    let step = 1;
    let range = part;
    const slash = part.split('/');
    if (slash.length === 2) {
      range = slash[0] ?? '*';
      step = Number(slash[1]);
    }
    let lo: number;
    let hi: number;
    if (range === '*') {
      lo = min;
      hi = max;
    } else if (range.includes('-')) {
      const [a, b] = range.split('-');
      lo = names ? nameToNum(a ?? '', names) : Number(a);
      hi = names ? nameToNum(b ?? '', names) : Number(b);
    } else {
      lo = hi = names ? nameToNum(range, names) : Number(range);
    }
    if (Number.isNaN(lo) || Number.isNaN(hi) || Number.isNaN(step) || step < 1) continue;
    for (let v = lo; v <= hi; v += step) if (v >= min && v <= max) out.add(v);
  }
  return out.size ? [...out].sort((a, b) => a - b) : [];
}

function range(min: number, max: number): number[] {
  return Array.from({ length: max - min + 1 }, (_, i) => i + min);
}

const pad = (n: number): string => String(n).padStart(2, '0');

/**
 * Compute the next UTC instant a 5-field cron expression fires, interpreting the
 * schedule in `timezone`, strictly after `from`. Returns `null` for a malformed
 * expression or when no match is found within a one-year horizon.
 *
 * Standard 5-field layout: `minute hour day-of-month month day-of-week`.
 * Day-of-month / day-of-week follow Vixie cron semantics: if BOTH are
 * restricted, a day matches when EITHER matches.
 */
export function computeNextRunAt(cronExpr: string, timezone: string, from: Date): Date | null {
  const parts = cronExpr.trim().split(/\s+/);
  if (parts.length !== 5) return null;

  const minutes = parseField(parts[0] ?? '*', 0, 59);
  const hours = parseField(parts[1] ?? '*', 0, 23);
  const doms = parseField(parts[2] ?? '*', 1, 31);
  const months = parseField(parts[3] ?? '*', 1, 12);
  const dows = parseField(parts[4] ?? '*', 0, 7, DOW_NAMES);

  const minuteList = minutes === 'any' ? range(0, 59) : minutes;
  const hourList = hours === 'any' ? range(0, 23) : hours;

  const matchNum = (set: FieldSet, v: number) => set === 'any' || set.includes(v);
  const matchDow = (v: number) => dows === 'any' || dows.includes(v) || (v === 0 && dows.includes(7));
  const domAny = doms === 'any';
  const dowAny = dows === 'any';

  // Anchor the search on the wall-clock "from" date within the subscription's tz.
  const zFrom = toZonedTime(from, timezone);
  const baseY = zFrom.getFullYear();
  const baseM = zFrom.getMonth();
  const baseD = zFrom.getDate();

  for (let off = 0; off <= 366; off++) {
    const probe = new Date(baseY, baseM, baseD + off);
    const y = probe.getFullYear();
    const mo = probe.getMonth();
    const d = probe.getDate();
    if (!matchNum(months, mo + 1)) continue;

    const domOk = matchNum(doms, d);
    const dowOk = matchDow(probe.getDay());
    const dayMatch = domAny && dowAny
      ? true
      : !domAny && !dowAny
        ? domOk || dowOk
        : domAny
          ? dowOk
          : domOk;
    if (!dayMatch) continue;

    for (const h of hourList) {
      for (const m of minuteList) {
        // Interpret the candidate wall-clock time as local to `timezone`; a
        // string form is unambiguous for date-fns-tz's `fromZonedTime`.
        const cand = fromZonedTime(`${y}-${pad(mo + 1)}-${pad(d)}T${pad(h)}:${pad(m)}:00`, timezone);
        if (cand.getTime() > from.getTime()) return cand;
      }
    }
  }
  return null;
}
