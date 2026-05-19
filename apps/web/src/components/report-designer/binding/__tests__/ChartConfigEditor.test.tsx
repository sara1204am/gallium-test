// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { ChartElement } from '@ga10/shared';

import { ChartConfigEditor } from '../ChartConfigEditor';
import {
  makeChartElement,
  makeInspectorDataSource,
  renderWithIntl,
} from './test-utils';
import { openDropdown } from './dropdown-utils';

describe('ChartConfigEditor', () => {
  it('renders the chart-type, category and value controls', () => {
    renderWithIntl(
      <ChartConfigEditor
        element={makeChartElement()}
        onChange={() => {}}
        dataSources={[makeInspectorDataSource()]}
      />,
    );
    expect(screen.getByText('Chart type')).toBeInTheDocument();
    expect(screen.getByText('Category column')).toBeInTheDocument();
    expect(screen.getByText('Value columns')).toBeInTheDocument();
  });

  it('changes the chart type', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const onChange = vi.fn<(p: Partial<ChartElement>) => void>();
    const { container } = renderWithIntl(
      <ChartConfigEditor
        element={makeChartElement({ chartType: 'bar' })}
        onChange={onChange}
        dataSources={[makeInspectorDataSource()]}
      />,
    );
    // The first `.p-dropdown` is the chart-type dropdown.
    await openDropdown(user, container, 0);
    await user.click(await screen.findByText('Donut'));
    expect(onChange).toHaveBeenCalledWith({ chartType: 'donut' });
  });

  it('shows the single-series hint for a pie chart', () => {
    renderWithIntl(
      <ChartConfigEditor
        element={makeChartElement({ chartType: 'pie' })}
        onChange={() => {}}
        dataSources={[makeInspectorDataSource()]}
      />,
    );
    expect(
      screen.getByText('Pie and donut charts plot a single series.'),
    ).toBeInTheDocument();
  });

  it('edits the chart title', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn<(p: Partial<ChartElement>) => void>();
    renderWithIntl(
      <ChartConfigEditor
        element={makeChartElement({ title: undefined })}
        onChange={onChange}
        dataSources={[makeInspectorDataSource()]}
      />,
    );
    await user.type(screen.getByLabelText('Chart title'), 'X');
    expect(onChange).toHaveBeenCalledWith({ title: 'X' });
  });
});
