import { describe, expect, it } from 'vitest';
import { ELEMENT_TYPES } from './elementConfig';

describe('ELEMENT_TYPES (component palette)', () => {
  it('hides the conditional element from the palette', () => {
    expect(ELEMENT_TYPES.some((e) => e.type === 'conditional')).toBe(false);
  });

  it('offers a single shape entry with a default kind in defaultProps', () => {
    const shapes = ELEMENT_TYPES.filter((e) => e.type === 'shape');
    expect(shapes).toHaveLength(1);
    expect(shapes[0]!.defaultProps.shape).toBe('rectangle');
  });

  it('gives every palette entry a unique key (id ?? type)', () => {
    const keys = ELEMENT_TYPES.map((e) => e.id ?? e.type);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('the shape entry ships a default style so it is visible on insert', () => {
    const s = ELEMENT_TYPES.find((e) => e.type === 'shape');
    const st = s?.defaultStyle ?? {};
    expect(Boolean(st.backgroundColor) || Boolean(st.borderWidth)).toBe(true);
  });
});
