import { describe, expect, it } from 'vitest';
import { initialsFor } from './initials';

describe('initialsFor', () => {
  it('returns an empty string for an empty or whitespace-only name', () => {
    expect(initialsFor('')).toBe('');
    expect(initialsFor('   ')).toBe('');
  });

  it('returns the single uppercased initial for a one-word name', () => {
    expect(initialsFor('Denis')).toBe('D');
    expect(initialsFor('sara')).toBe('S');
  });

  it('combines first and last word initials for a multi-word name', () => {
    expect(initialsFor('Abel Gallo Ruiz')).toBe('AR');
    expect(initialsFor('john doe')).toBe('JD');
  });

  it('collapses repeated whitespace between words', () => {
    expect(initialsFor('  Jane    Smith  ')).toBe('JS');
  });
});
