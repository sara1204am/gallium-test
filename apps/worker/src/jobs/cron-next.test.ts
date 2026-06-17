import { describe, it, expect } from 'vitest';
import { computeNextRunAt } from './cron-next';

// America/La_Paz is a fixed UTC-4 (no DST), which keeps these assertions stable.
const TZ = 'America/La_Paz';

describe('computeNextRunAt', () => {
  it('returns the next daily fire as a UTC instant honoring the timezone', () => {
    // 09:00 La_Paz == 13:00 UTC. `from` is 06:00 local (10:00 UTC) → same-day fire.
    const from = new Date('2026-06-02T10:00:00Z');
    const next = computeNextRunAt('0 9 * * *', TZ, from);
    expect(next?.toISOString()).toBe('2026-06-02T13:00:00.000Z');
  });

  it('rolls to the next day when today\'s fire already passed', () => {
    // 14:00 local (18:00 UTC) is after 09:00 local → next fire is tomorrow 13:00 UTC.
    const from = new Date('2026-06-02T18:00:00Z');
    const next = computeNextRunAt('0 9 * * *', TZ, from);
    expect(next?.toISOString()).toBe('2026-06-03T13:00:00.000Z');
  });

  it('honors a day-of-week restriction (Mondays only)', () => {
    // 2026-06-01 is a Monday. From the prior Saturday, next Monday 08:00 local = 12:00 UTC.
    const from = new Date('2026-05-30T12:00:00Z');
    const next = computeNextRunAt('0 8 * * mon', TZ, from);
    expect(next?.toISOString()).toBe('2026-06-01T12:00:00.000Z');
  });

  it('returns null for a malformed expression (fails closed, never fires)', () => {
    const from = new Date('2026-06-02T10:00:00Z');
    expect(computeNextRunAt('not a cron', TZ, from)).toBeNull();
    expect(computeNextRunAt('0 9 * *', TZ, from)).toBeNull(); // 4 fields
  });

  it('is strictly greater than `from` (never returns the current minute)', () => {
    const from = new Date('2026-06-02T13:00:00Z'); // exactly 09:00 local
    const next = computeNextRunAt('0 9 * * *', TZ, from);
    expect(next?.toISOString()).toBe('2026-06-03T13:00:00.000Z');
  });
});
