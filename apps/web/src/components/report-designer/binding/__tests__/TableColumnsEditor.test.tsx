// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { TableElement } from '@ga10/shared';

import { TableColumnsEditor } from '../TableColumnsEditor';
import {
  makeTableElement,
  makeInspectorDataSource,
  renderWithIntl,
} from './test-utils';

describe('TableColumnsEditor', () => {
  it('lists the configured columns', () => {
    const { container } = renderWithIntl(
      <TableColumnsEditor
        element={makeTableElement()}
        onChange={() => {}}
        dataSources={[makeInspectorDataSource()]}
      />,
    );
    // Each configured column renders a header text input; the table seeds two.
    const headerInputs = container.querySelectorAll<HTMLInputElement>(
      'input[aria-label="Header"]',
    );
    expect(headerInputs).toHaveLength(2);
    expect(headerInputs[0]?.value).toBe('Name');
    expect(headerInputs[1]?.value).toBe('Amount');
  });

  it('adds a column on the add button', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn<(p: Partial<TableElement>) => void>();
    renderWithIntl(
      <TableColumnsEditor
        element={makeTableElement()}
        onChange={onChange}
        dataSources={[makeInspectorDataSource()]}
      />,
    );
    await user.click(screen.getByRole('button', { name: /Add column/ }));
    expect(onChange).toHaveBeenCalled();
    const patch = onChange.mock.calls[0]?.[0];
    expect(patch?.columns).toHaveLength(3);
  });

  it('removes a column on the trash button', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn<(p: Partial<TableElement>) => void>();
    renderWithIntl(
      <TableColumnsEditor
        element={makeTableElement()}
        onChange={onChange}
        dataSources={[makeInspectorDataSource()]}
      />,
    );
    const removeButtons = screen.getAllByRole('button', {
      name: 'Remove column',
    });
    expect(removeButtons[0]).toBeDefined();
    if (removeButtons[0]) await user.click(removeButtons[0]);
    const patch = onChange.mock.calls[0]?.[0];
    expect(patch?.columns).toHaveLength(1);
  });

  it('shows the empty state with no columns', () => {
    renderWithIntl(
      <TableColumnsEditor
        element={makeTableElement({ columns: [] })}
        onChange={() => {}}
        dataSources={[makeInspectorDataSource()]}
      />,
    );
    expect(
      screen.getByText('No columns yet — add one.'),
    ).toBeInTheDocument();
  });
});
