'use client';

// Report Designer — Shape element renderer (RD-2).
//
// Renders a `ShapeElement` (`type: 'shape'`) — a static visual primitive:
// rectangle, line (a 1px-tall horizontal rule), or ellipse. Carries no data.
// Colour / border come from the typed `ElementStyle`.

import type { CSSProperties } from 'react';

import type { ShapeRendererProps } from './types';
import { elementStyleToCss } from './style';

/** Build the shape-specific CSS on top of the shared element style. */
function shapeCss(element: ShapeRendererProps['element']): CSSProperties {
  const base = elementStyleToCss(element.style);
  // A shape's "fill" is its backgroundColor; default to a light gray so an
  // unstyled shape is visible on the canvas.
  const fill = base.backgroundColor ?? '#e5e7eb';
  const borderColor = base.borderColor ?? '#9ca3af';
  const borderWidth = base.borderWidth ?? '1px';

  switch (element.shape) {
    case 'rectangle':
      return {
        width: '100%',
        height: '100%',
        backgroundColor: fill,
        borderColor,
        borderWidth,
        borderStyle: 'solid',
        borderRadius: base.borderRadius,
      };
    case 'ellipse':
      return {
        width: '100%',
        height: '100%',
        backgroundColor: fill,
        borderColor,
        borderWidth,
        borderStyle: 'solid',
        borderRadius: '50%',
      };
    case 'line':
      // A line is a vertically-centred horizontal rule spanning the box.
      return {
        width: '100%',
        height: `${base.borderWidth ?? '2px'}`,
        backgroundColor: borderColor,
        marginTop: 'auto',
        marginBottom: 'auto',
      };
    default: {
      const _never: never = element.shape;
      return _never;
    }
  }
}

export function ShapeRenderer({
  element,
}: ShapeRendererProps): React.JSX.Element {
  return (
    <div
      data-testid="rd-shape"
      data-element-type="shape"
      data-shape-kind={element.shape}
      className="ga10-rd-shape flex h-full w-full items-center"
      aria-hidden="true"
    >
      <div style={shapeCss(element)} />
    </div>
  );
}
