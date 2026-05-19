// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { DataBinding } from '@ga10/shared';

import { BindingPicker } from '../BindingPicker';
import {
  makeInspectorDataSource,
  makeVariable,
  renderWithIntl,
} from './test-utils';

describe('BindingPicker', () => {
  it('shows the column picker for a column binding', () => {
    const { container } = renderWithIntl(
      <BindingPicker
        value={{ dataSourceId: 'main', column: 'full_name' }}
        onChange={() => {}}
        dataSources={[makeInspectorDataSource()]}
        variables={[makeVariable()]}
      />,
    );
    expect(
      container.querySelector('.ga10-rd-column-picker'),
    ).toBeInTheDocument();
    expect(
      container.querySelector('.ga10-rd-variable-picker'),
    ).not.toBeInTheDocument();
  });

  it('shows the variable picker for a variable binding', () => {
    const { container } = renderWithIntl(
      <BindingPicker
        value={{ variable: 'total' }}
        onChange={() => {}}
        dataSources={[makeInspectorDataSource()]}
        variables={[makeVariable()]}
      />,
    );
    expect(
      container.querySelector('.ga10-rd-variable-picker'),
    ).toBeInTheDocument();
    expect(
      container.querySelector('.ga10-rd-column-picker'),
    ).not.toBeInTheDocument();
  });

  it('switches to a variable binding skeleton on toggle', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const onChange = vi.fn<(b: DataBinding | null) => void>();
    renderWithIntl(
      <BindingPicker
        value={{ dataSourceId: 'main', column: 'full_name' }}
        onChange={onChange}
        dataSources={[makeInspectorDataSource()]}
        variables={[makeVariable({ name: 'total' })]}
      />,
    );
    // The SelectButton renders the mode labels as buttons.
    await user.click(screen.getByText('Variable'));
    expect(onChange).toHaveBeenCalledWith({ variable: 'total' });
  });

  it('offers a clear control when allowClear and a value are set', () => {
    const onChange = vi.fn<(b: DataBinding | null) => void>();
    renderWithIntl(
      <BindingPicker
        value={{ dataSourceId: 'main', column: 'full_name' }}
        onChange={onChange}
        dataSources={[makeInspectorDataSource()]}
        variables={[makeVariable()]}
        allowClear
      />,
    );
    expect(
      screen.getByRole('button', { name: 'Clear binding' }),
    ).toBeInTheDocument();
  });
});
