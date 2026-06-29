import { describe, expect, it } from 'vitest';
import { autoDarkColors } from './theme-utils';

const light = {
  primary: '#3366cc',
  primaryFg: '#ffffff',
  bg: '#ffffff',
  fg: '#0f172a',
  border: '#e2e8f0',
  muted: '#64748b',
  danger: '#dc2626',
  radius: '8px',
};

describe('autoDarkColors', () => {
  it('passes danger and radius through unchanged', () => {
    const dark = autoDarkColors(light);
    expect(dark.danger).toBe(light.danger);
    expect(dark.radius).toBe(light.radius);
  });

  it('uses fixed dark foreground/primaryFg tokens', () => {
    const dark = autoDarkColors(light);
    expect(dark.primaryFg).toBe('#0f172a');
    expect(dark.fg).toBe('#e2e8f0');
  });

  it('derives valid 6-digit hex colors for hue-based tokens', () => {
    const dark = autoDarkColors(light);
    for (const token of [dark.primary, dark.bg, dark.border, dark.muted]) {
      expect(token).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('produces a dark, low-lightness background', () => {
    // bg is hslToHex(h, 30, 8) -> very dark. Parse luminance roughly.
    const dark = autoDarkColors(light);
    const r = parseInt(dark.bg.slice(1, 3), 16);
    expect(r).toBeLessThan(60);
  });

  it('handles an achromatic (grey) primary without NaN', () => {
    const dark = autoDarkColors({ ...light, primary: '#808080' });
    expect(dark.primary).toMatch(/^#[0-9a-f]{6}$/);
    expect(dark.bg).toMatch(/^#[0-9a-f]{6}$/);
  });
});
