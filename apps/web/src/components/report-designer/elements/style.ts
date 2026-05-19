// Report Designer — element style mapping (RD-2).
//
// `ElementStyle` is a deliberately small, typed subset (REPORT_DESIGNER_DESIGN
// §2 "no raw inline styles"). This module is the ONE place that turns that
// typed subset into a React `CSSProperties` object — renderers never assemble
// inline styles ad hoc.

import type { CSSProperties } from 'react';

import type { ElementStyle, TextAlign } from '@ga10/shared';

/** Map a {@link TextAlign} to a CSS `text-align` value. */
function toCssTextAlign(a: TextAlign): CSSProperties['textAlign'] {
  return a;
}

/**
 * Convert the typed {@link ElementStyle} subset into a `CSSProperties` object.
 * Every property is whitelisted here — nothing arbitrary reaches the DOM.
 */
export function elementStyleToCss(style?: ElementStyle): CSSProperties {
  if (!style) return {};
  const css: CSSProperties = {};
  if (style.fontSize !== undefined) css.fontSize = `${style.fontSize}px`;
  if (style.fontWeight !== undefined) css.fontWeight = style.fontWeight;
  if (style.fontStyle !== undefined) css.fontStyle = style.fontStyle;
  if (style.color !== undefined) css.color = style.color;
  if (style.backgroundColor !== undefined) {
    css.backgroundColor = style.backgroundColor;
  }
  if (style.textAlign !== undefined) {
    css.textAlign = toCssTextAlign(style.textAlign);
  }
  if (style.borderWidth !== undefined) {
    css.borderWidth = `${style.borderWidth}px`;
    css.borderStyle = 'solid';
  }
  if (style.borderColor !== undefined) css.borderColor = style.borderColor;
  if (style.borderRadius !== undefined) {
    css.borderRadius = `${style.borderRadius}px`;
  }
  if (style.padding !== undefined) css.padding = `${style.padding}px`;
  return css;
}
