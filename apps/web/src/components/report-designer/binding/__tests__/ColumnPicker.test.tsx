// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { ColumnBinding } from '@ga10/shared';

import { ColumnPicker } from '../ColumnPicker';
import { makeInspectorDataSource, renderWithIntl } from './test-utils';
import { openDropdown } from './dropdown-utils';

describe('ColumnPicker', () => {
  it('renders the data-source and column dropdowns', () => {
    renderWithIntl(
      <ColumnPicker
        value={null}
        onChange={() => {}}
        dataSources={[makeInspectorDataSource()]}
      />,
    );
    expect(screen.getByText('Data source')).toBeInTheDocument();
    expect(screen.getByText('Column')).toBeInTheDocument();
  });

  it('emits a column binding when a column is picked', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const onChange = vi.fn<(b: ColumnBinding | null) => void>();
    const { container } = renderWithIntl(
      <ColumnPicker
        value={{ dataSourceId: 'main', column: '' }}
        onChange={onChange}
        dataSources={[makeInspectorDataSource()]}
      />,
    );
    // The second `.p-dropdown` is the column dropdown.
    await openDropdown(user, container, 1);
    await user.click(await screen.findByText('Full name'));

    expect(onChange).toHaveBeenCalledWith({
      dataSourceId: 'main',
      column: 'full_name',
    });
  });

  it('shows the numeric-only hint when numericOnly is set', () => {
    renderWithIntl(
      <ColumnPicker
        value={{ dataSourceId: 'main', column: '' }}
        onChange={() => {}}
        dataSources={[makeInspectorDataSource()]}
        numericOnly
      />,
    );
    expect(
      screen.getByText('Only numeric columns can be aggregated.'),
    ).toBeInTheDocument();
  });
});
