import { afterEach, describe, expect, it } from 'vitest';
import {
  formatCount,
  formatDate,
  formatDateTime,
  formatTime,
  previewDateTime,
} from './datetime';
import { type DateTimeConfig, setDateTimeConfig } from './datetime-config';

// A fixed instant (UTC). 14:30:05Z is mid-afternoon in UTC and morning in
// La Paz (UTC-4), which makes timezone shifts observable.
const SAMPLE = '2026-06-02T14:30:05Z';

function withConfig(config: DateTimeConfig) {
  setDateTimeConfig(config);
}

afterEach(() => {
  // Restore the module-global to its code default so tests stay isolated.
  setDateTimeConfig({ dateFormat: 'long', timeFormat: '24h', timeZone: 'UTC' });
});

describe('formatDate — date order presets (UTC)', () => {
  it.each([
    ['long', '02 Jun 2026'],
    ['dmy', '02/06/2026'],
    ['mdy', '06/02/2026'],
    ['iso', '2026-06-02'],
  ] as const)('renders %s', (dateFormat, expected) => {
    withConfig({ dateFormat, timeFormat: '24h', timeZone: 'UTC' });
    expect(formatDate(SAMPLE)).toBe(expected);
  });

  it('numeric presets emit only digits/separators (no localized month, no U+202F)', () => {
    for (const dateFormat of ['dmy', 'mdy', 'iso'] as const) {
      withConfig({ dateFormat, timeFormat: '24h', timeZone: 'UTC' });
      const out = formatDate(SAMPLE);
      expect(out).toMatch(/^[\d/-]+$/);
      expect(out).not.toContain(' ');
    }
  });
});

describe('formatTime / formatDateTime — clock presets', () => {
  it('24h shows zero-padded hours', () => {
    withConfig({ dateFormat: 'long', timeFormat: '24h', timeZone: 'UTC' });
    expect(formatTime(SAMPLE)).toBe('14:30:05');
    expect(formatDateTime(SAMPLE)).toBe('02 Jun 2026, 14:30');
  });

  it('12h shows AM/PM with a 12-based hour', () => {
    withConfig({ dateFormat: 'long', timeFormat: '12h', timeZone: 'UTC' });
    expect(formatTime(SAMPLE)).toBe('02:30:05 PM');
    expect(formatDateTime(SAMPLE)).toBe('02 Jun 2026, 02:30 PM');
  });

  it('12h maps midnight to 12 AM and noon to 12 PM', () => {
    withConfig({ dateFormat: 'iso', timeFormat: '12h', timeZone: 'UTC' });
    expect(formatTime('2026-06-02T00:00:00Z')).toBe('12:00:00 AM');
    expect(formatTime('2026-06-02T12:00:00Z')).toBe('12:00:00 PM');
  });

  it('normalizes the hour-24 midnight quirk to 00 under 24h', () => {
    withConfig({ dateFormat: 'iso', timeFormat: '24h', timeZone: 'UTC' });
    expect(formatTime('2026-06-02T00:00:00Z')).toBe('00:00:00');
  });
});

describe('timezone is read from config, not the host (SSR/client parity)', () => {
  it('shifts the time into the configured zone', () => {
    withConfig({ dateFormat: 'iso', timeFormat: '24h', timeZone: 'America/La_Paz' }); // UTC-4
    expect(formatTime(SAMPLE)).toBe('10:30:05');
    expect(formatDate(SAMPLE)).toBe('2026-06-02');
  });

  it('rolls the date back when the zone crosses midnight', () => {
    // 02:30Z is 22:30 of the PREVIOUS day in UTC-4.
    withConfig({ dateFormat: 'iso', timeFormat: '24h', timeZone: 'America/La_Paz' });
    expect(formatDate('2026-06-02T02:30:00Z')).toBe('2026-06-01');
    expect(formatTime('2026-06-02T02:30:00Z')).toBe('22:30:00');
  });

  it('is deterministic for a given config — the parity guarantee', () => {
    // Output depends ONLY on the injected config (Intl with an explicit
    // timeZone ignores the host TZ), so SSR and the first client render — both
    // seeded with the same config — produce byte-identical strings.
    const config: DateTimeConfig = { dateFormat: 'dmy', timeFormat: '12h', timeZone: 'Europe/Madrid' };
    withConfig(config);
    const first = formatDateTime(SAMPLE);
    withConfig(config);
    const second = formatDateTime(SAMPLE);
    expect(first).toBe(second);
  });
});

describe('defaults reproduce the prior behavior (long / 24h / UTC)', () => {
  it('matches the legacy output when config is left at defaults', () => {
    setDateTimeConfig({ dateFormat: 'long', timeFormat: '24h', timeZone: 'UTC' });
    expect(formatDate(SAMPLE)).toBe('02 Jun 2026');
    expect(formatDateTime(SAMPLE)).toBe('02 Jun 2026, 14:30');
    expect(formatTime(SAMPLE)).toBe('14:30:05');
  });
});

describe('invalid / empty input', () => {
  it.each([null, undefined, '', 'not-a-date'])('returns — for %p', (input) => {
    expect(formatDate(input)).toBe('—');
    expect(formatDateTime(input)).toBe('—');
    expect(formatTime(input)).toBe('—');
  });
});

describe('previewDateTime — explicit config for the settings UI', () => {
  it('formats with the passed config (independent of the global)', () => {
    setDateTimeConfig({ dateFormat: 'long', timeFormat: '24h', timeZone: 'UTC' });
    const out = previewDateTime(SAMPLE, { dateFormat: 'mdy', timeFormat: '12h', timeZone: 'America/La_Paz' });
    expect(out).toBe('06/02/2026 · 10:30:05 AM');
  });

  it('returns — for empty input and ? for an invalid timezone', () => {
    expect(previewDateTime(null, { dateFormat: 'iso', timeFormat: '24h', timeZone: 'UTC' })).toBe('—');
    expect(previewDateTime(SAMPLE, { dateFormat: 'iso', timeFormat: '24h', timeZone: 'Not/AZone' })).toBe('?');
  });
});

describe('formatCount', () => {
  it('groups thousands and handles edge cases', () => {
    expect(formatCount(1234567)).toBe('1,234,567');
    expect(formatCount(-1234)).toBe('-1,234');
    expect(formatCount(0)).toBe('0');
    expect(formatCount(null)).toBe('0');
    expect(formatCount(Number.NaN)).toBe('0');
  });
});
