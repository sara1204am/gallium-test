import { describe, expect, it } from 'vitest';
import { formatBuildDate } from './format';

describe('formatBuildDate', () => {
  it('returns an em dash for an empty string', () => {
    expect(formatBuildDate('')).toBe('—');
  });

  it('returns an em dash for an unparseable value', () => {
    expect(formatBuildDate('not-a-date')).toBe('—');
  });

  it('formats a valid ISO timestamp to a non-empty, year-bearing label', () => {
    const out = formatBuildDate('2026-06-27T13:35:24.560Z');
    expect(out).not.toBe('—');
    // The year is present in every locale's medium date style, unlike month/day
    // ordering or separators, so it is the stable thing to assert across runners.
    expect(out).toContain('2026');
  });

  it('accepts a date-only ISO string', () => {
    expect(formatBuildDate('2026-01-15')).toContain('2026');
  });
});
