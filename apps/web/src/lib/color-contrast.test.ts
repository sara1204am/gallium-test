import { describe, expect, it } from 'vitest';
import { contrastRatio, luminance } from './color-contrast';

describe('contrastRatio', () => {
  it('returns ~21 for black on white', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 0);
  });

  it('returns 1 for identical colors', () => {
    expect(contrastRatio('#ff6b35', '#ff6b35')).toBeCloseTo(1, 0);
  });

  it('returns ~3.0 for #ff6b35 on white', () => {
    const r = contrastRatio('#ff6b35', '#ffffff');
    expect(r).toBeGreaterThan(2.5);
    expect(r).toBeLessThan(3.5);
  });

  it('handles 3-char hex gracefully (falls back to 0)', () => {
    // 3-char hex isn't supported, but it should not throw.
    const r = contrastRatio('#fff', '#000');
    expect(Number.isFinite(r)).toBe(true);
  });
});

describe('luminance', () => {
  it('returns 1 for white', () => {
    expect(luminance('#ffffff')).toBeCloseTo(1, 2);
  });
  it('returns 0 for black', () => {
    expect(luminance('#000000')).toBeCloseTo(0, 2);
  });
});
