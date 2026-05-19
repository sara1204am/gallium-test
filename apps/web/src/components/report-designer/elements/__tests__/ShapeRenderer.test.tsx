// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';

import { ShapeRenderer } from '../ShapeRenderer';
import { EMPTY_RENDER_DATA } from '../types';
import { makeShapeElement, renderWithIntl } from './test-utils';

describe('ShapeRenderer', () => {
  it('renders a rectangle shape', () => {
    renderWithIntl(
      <ShapeRenderer
        element={makeShapeElement({ shape: 'rectangle' })}
        data={EMPTY_RENDER_DATA}
      />,
    );
    expect(screen.getByTestId('rd-shape')).toHaveAttribute(
      'data-shape-kind',
      'rectangle',
    );
  });

  it('renders a line shape', () => {
    renderWithIntl(
      <ShapeRenderer
        element={makeShapeElement({ shape: 'line' })}
        data={EMPTY_RENDER_DATA}
      />,
    );
    expect(screen.getByTestId('rd-shape')).toHaveAttribute(
      'data-shape-kind',
      'line',
    );
  });

  it('renders an ellipse shape', () => {
    renderWithIntl(
      <ShapeRenderer
        element={makeShapeElement({ shape: 'ellipse' })}
        data={EMPTY_RENDER_DATA}
      />,
    );
    expect(screen.getByTestId('rd-shape')).toHaveAttribute(
      'data-shape-kind',
      'ellipse',
    );
  });
});
