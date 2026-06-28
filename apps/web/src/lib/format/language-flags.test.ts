import { describe, expect, it } from 'vitest';
import { flagCountryForLang, flagClassForLang, flagClassesForLangs } from './language-flags';

describe('flagCountryForLang', () => {
  it('maps a known language to its country suffix', () => {
    expect(flagCountryForLang('en')).toBe('gb');
    expect(flagCountryForLang('ar')).toBe('sa');
  });

  it('is case-insensitive', () => {
    expect(flagCountryForLang('EN')).toBe('gb');
  });

  it('prefers an explicit 2-letter region over the language map', () => {
    expect(flagCountryForLang('en-US')).toBe('us');
    expect(flagCountryForLang('pt-br')).toBe('br');
  });

  it('falls back to the language map when the region is not 2 letters', () => {
    expect(flagCountryForLang('en-x')).toBe('gb');
  });

  it('returns null for empty or unknown codes', () => {
    expect(flagCountryForLang('')).toBeNull();
    expect(flagCountryForLang('zz')).toBeNull();
  });
});

describe('flagClassForLang', () => {
  it('builds an fi class for a known language', () => {
    expect(flagClassForLang('es')).toBe('fi fi-es');
  });

  it('returns the neutral fi-xx class for unknown languages', () => {
    expect(flagClassForLang('zz')).toBe('fi fi-xx');
  });
});

describe('flagClassesForLangs', () => {
  it('maps an array of codes', () => {
    expect(flagClassesForLangs(['en', 'zz'])).toEqual(['fi fi-gb', 'fi fi-xx']);
  });

  it('returns an empty array for no codes', () => {
    expect(flagClassesForLangs([])).toEqual([]);
  });
});
