import { describe, expect, it } from 'vitest';
import { isValidPhone, toE164, toDisplayPhone, normalisePhone } from './phone-format';

describe('isValidPhone', () => {
  it('accepts a valid Spanish mobile (default region)', () => {
    expect(isValidPhone('612 34 56 78')).toBe(true);
  });

  it('rejects obvious garbage', () => {
    expect(isValidPhone('abc')).toBe(false);
    expect(isValidPhone('')).toBe(false);
  });

  it('respects an explicit region', () => {
    expect(isValidPhone('(202) 555-0182', 'US')).toBe(true);
  });
});

describe('toE164', () => {
  it('normalises a national number to E.164 using the default region', () => {
    expect(toE164('612 34 56 78')).toBe('+34612345678');
  });

  it('keeps an already-prefixed international number', () => {
    expect(toE164('+1 202 555 0182')).toBe('+12025550182');
  });

  it('returns null for unparseable input', () => {
    expect(toE164('not a phone')).toBeNull();
  });
});

describe('toDisplayPhone', () => {
  it('formats a same-region number nationally', () => {
    const out = toDisplayPhone('+34612345678', 'ES');
    expect(out).toContain('612');
    expect(out).not.toMatch(/^\+34/);
  });

  it('formats a foreign number internationally', () => {
    const out = toDisplayPhone('+12025550182', 'ES');
    expect(out.startsWith('+1')).toBe(true);
  });

  it('returns the raw input when unparseable', () => {
    expect(toDisplayPhone('garbage')).toBe('garbage');
  });
});

describe('normalisePhone', () => {
  it('returns the E.164 form when parseable', () => {
    expect(normalisePhone('612 34 56 78')).toBe('+34612345678');
  });

  it('falls back to the trimmed raw string when unparseable', () => {
    expect(normalisePhone('  garbage  ')).toBe('garbage');
  });
});
