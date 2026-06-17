import { describe, expect, it } from 'vitest';
import { namesMatch, normalize } from './normalize';

describe('normalize', () => {
  it('lowercases and trims', () => {
    expect(normalize('  Hello  ')).toBe('hello');
  });

  it('collapses internal whitespace', () => {
    expect(normalize('a   b\t c')).toBe('a b c');
  });

  it('strips Spanish diacritics', () => {
    expect(normalize('José Pérez')).toBe('jose perez');
    expect(normalize('Constitución')).toBe('constitucion');
  });

  it('strips accents on Aymara/Quechua-style names', () => {
    // ñ (U+00F1) decomposes under NFD to n + combining tilde, which is stripped.
    expect(normalize('Wañuy')).toBe('wanuy');
    expect(normalize('Mamani Quispe')).toBe('mamani quispe');
  });
});

describe('namesMatch', () => {
  it('matches case/space/diacritic-insensitively', () => {
    expect(namesMatch('  jose perez ', 'José Pérez')).toBe(true);
  });

  it('rejects a non-match', () => {
    expect(namesMatch('jose', 'José Pérez')).toBe(false);
  });

  it('rejects when expected is empty (fail-closed)', () => {
    expect(namesMatch('', '')).toBe(false);
    expect(namesMatch('anything', '   ')).toBe(false);
  });
});
