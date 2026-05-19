// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';

import { ChartRenderer } from '../ChartRenderer';
import { EMPTY_RENDER_DATA } from '../types';
import { makeChartElement, makeRenderData, renderWithIntl } from './test-utils';

describe('ChartRenderer', () => {
  it('renders a chart element marked with its chart type', () => {
    renderWithIntl(
      <ChartRenderer
        element={makeChartElement({ chartType: 'bar' })}
        data={makeRenderData()}
      />,
    );
    const chart = screen.getByTestId('rd-chart');
    expect(chart).toHaveAttribute('data-chart-type', 'bar');
  });

  it('renders the optional title', () => {
    renderWithIntl(
      <ChartRenderer
        element={makeChartElement({ title: 'Revenue by office' })}
        data={makeRenderData()}
      />,
    );
    expect(screen.getByText('Revenue by office')).toBeInTheDocument();
  });

  it('shows the unbound placeholder when there is no data', () => {
    renderWithIntl(
      <ChartRenderer
        element={makeChartElement()}
        data={EMPTY_RENDER_DATA}
        mode="design"
      />,
    );
    expect(
      screen.getByText('Bind a data source to plot this chart'),
    ).toBeInTheDocument();
  });

  it('reflects a donut chart type on the host element', () => {
    renderWithIntl(
      <ChartRenderer
        element={makeChartElement({ chartType: 'donut' })}
        data={makeRenderData()}
      />,
    );
    expect(screen.getByTestId('rd-chart')).toHaveAttribute(
      'data-chart-type',
      'donut',
    );
  });
});
