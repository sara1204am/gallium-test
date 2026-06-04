import { describe, expect, it } from 'vitest';
import { ELEMENT_TYPES } from './elementConfig';

describe('ELEMENT_TYPES (component palette)', () => {
  it('hides the conditional element from the palette', () => {
    expect(ELEMENT_TYPES.some((e) => e.type === 'conditional')).toBe(false);
  });

  it('offers four shape variants carrying a shape kind in defaultProps', () => {
    const shapes = ELEMENT_TYPES.filter((e) => e.type === 'shape');
    expect(shapes.map((s) => s.defaultProps.shape).sort()).toEqual(['band', 'ellipse', 'line', 'rectangle']);
  });

  it('gives every palette entry a unique key (id ?? type)', () => {
    const keys = ELEMENT_TYPES.map((e) => e.id ?? e.type);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('shape variants ship a default style so they are visible on insert', () => {
    for (const s of ELEMENT_TYPES.filter((e) => e.type === 'shape')) {
      const st = s.defaultStyle ?? {};
      expect(Boolean(st.backgroundColor) || Boolean(st.borderWidth)).toBe(true);
    }
  });
});
