import { describe, it, expect } from 'vitest';
import {
  resolvePath,
  interpolateTokens,
  evaluateConditional,
  formatPageNumber,
  computeBarcodeGeometry,
} from './render-utils';

describe('resolvePath / interpolateTokens', () => {
  it('resolves nested paths', () => {
    expect(resolvePath('a.b.c', { a: { b: { c: 7 } } })).toBe(7);
    expect(resolvePath('a.x', { a: {} })).toBeUndefined();
  });

  it('interpolates data tokens and blanks unknowns', () => {
    expect(interpolateTokens('Hola {{name}} ({{age}})', { name: 'Ada', age: 30 })).toBe('Hola Ada (30)');
    expect(interpolateTokens('{{missing}}', {})).toBe('');
  });
});

describe('evaluateConditional', () => {
  it('defaults to true on empty expression', () => {
    expect(evaluateConditional(undefined, {})).toBe(true);
    expect(evaluateConditional('', {})).toBe(true);
  });

  it('evaluates equality after token interpolation', () => {
    expect(evaluateConditional('{{status}} === active', { status: 'active' })).toBe(true);
    expect(evaluateConditional('{{status}} === active', { status: 'inactive' })).toBe(false);
    expect(evaluateConditional('{{status}} !== active', { status: 'inactive' })).toBe(true);
  });

  it('evaluates numeric comparisons', () => {
    expect(evaluateConditional('{{age}} >= 18', { age: 21 })).toBe(true);
    expect(evaluateConditional('{{age}} < 18', { age: 21 })).toBe(false);
  });

  it('treats a single truthy token correctly', () => {
    expect(evaluateConditional('{{flag}}', { flag: true })).toBe(true);
    expect(evaluateConditional('{{flag}}', { flag: false })).toBe(false);
    expect(evaluateConditional('{{flag}}', { flag: '' })).toBe(false);
  });
});

describe('formatPageNumber', () => {
  it('renders just the number by default', () => {
    expect(formatPageNumber({}, 3, 10)).toBe('3');
  });

  it('honors the n/total format', () => {
    expect(formatPageNumber({ format: 'n/total' }, 3, 10)).toBe('3 / 10');
  });

  it('wraps with prefix and suffix', () => {
    expect(formatPageNumber({ prefix: 'Página ', suffix: ' —' }, 2, 5)).toBe('Página 2 —');
  });
});

describe('computeBarcodeGeometry', () => {
  it('produces non-empty bar geometry and keeps the text', () => {
    const g = computeBarcodeGeometry('ABC123', 60);
    expect(g.bars.length).toBeGreaterThan(0);
    expect(g.text).toBe('ABC123');
    expect(g.barHeight).toBe(44);
  });

  it('is deterministic for the same value', () => {
    expect(computeBarcodeGeometry('X', 40)).toEqual(computeBarcodeGeometry('X', 40));
  });
});
