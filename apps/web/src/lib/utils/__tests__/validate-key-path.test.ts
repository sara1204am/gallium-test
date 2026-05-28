import { describe, expect, it } from 'vitest';
import { KEY_PATH_REGEX, validateKeyPath } from '../validate-key-path';

describe('validateKeyPath', () => {
  it('accepts simple ASCII paths', () => {
    expect(validateKeyPath('auth.login.title')).toBe(true);
    expect(validateKeyPath('singleKey')).toBe(true);
    expect(validateKeyPath('mixed_With-Punctuation.v2')).toBe(true);
  });

  it('accepts digits, dots, underscores, hyphens', () => {
    expect(validateKeyPath('a1.b_c-d.e2')).toBe(true);
  });

  it('rejects spaces', () => {
    expect(validateKeyPath('has space')).toBe(false);
    expect(validateKeyPath('a. b')).toBe(false);
  });

  it('rejects path separators', () => {
    expect(validateKeyPath('a/b')).toBe(false);
    expect(validateKeyPath('a\\b')).toBe(false);
  });

  it('rejects unicode characters', () => {
    expect(validateKeyPath('niño')).toBe(false);
    expect(validateKeyPath('clé.titre')).toBe(false);
    expect(validateKeyPath('日本語')).toBe(false);
  });

  it('rejects empty strings', () => {
    expect(validateKeyPath('')).toBe(false);
  });

  it('rejects non-string input', () => {
    expect(validateKeyPath(null as unknown as string)).toBe(false);
    expect(validateKeyPath(undefined as unknown as string)).toBe(false);
    expect(validateKeyPath(42 as unknown as string)).toBe(false);
  });

  it('rejects symbols outside the allowed set', () => {
    expect(validateKeyPath('a@b')).toBe(false);
    expect(validateKeyPath('a:b')).toBe(false);
    expect(validateKeyPath('a*b')).toBe(false);
    expect(validateKeyPath('a$b')).toBe(false);
  });

  it('exports the canonical regex', () => {
    expect(KEY_PATH_REGEX.source).toBe('^[a-zA-Z0-9._-]+$');
  });
});
