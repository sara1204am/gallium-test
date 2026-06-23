import { describe, it, expect } from 'vitest';
import { formatCaseCode } from './case-code';

describe('formatCaseCode', () => {
  it('zero-pads the sequence to 4 digits with the office code', () => {
    expect(formatCaseCode('SO', 1)).toBe('FOC-SO-0001');
    expect(formatCaseCode('PL', 42)).toBe('FOC-PL-0042');
  });
  it('does not truncate sequences beyond 4 digits', () => {
    expect(formatCaseCode('SO', 12345)).toBe('FOC-SO-12345');
  });
});
