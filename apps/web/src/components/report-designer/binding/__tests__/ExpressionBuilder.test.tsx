// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { Expression } from '@ga10/shared';

import { ExpressionBuilder } from '../ExpressionBuilder';
import {
  makeInspectorDataSource,
  makeVariable,
  renderWithIntl,
} from './test-utils';
import { openDropdown } from './dropdown-utils';

describe('ExpressionBuilder', () => {
  it('renders the aggregate sub-editor for an aggregate expression', () => {
    renderWithIntl(
      <ExpressionBuilder
        value={{ kind: 'aggregate', fn: 'count', dataSourceId: 'main' }}
        onChange={() => {}}
        dataSources={[makeInspectorDataSource()]}
        variables={[makeVariable()]}
      />,
    );
    expect(screen.getByText('Function')).toBeInTheDocument();
    expect(screen.getByText('Over data source')).toBeInTheDocument();
  });

  it('shows the read-back summary of the expression', () => {
    renderWithIntl(
      <ExpressionBuilder
        value={{
          kind: 'aggregate',
          fn: 'sum',
          dataSourceId: 'main',
          column: 'amount',
        }}
        onChange={() => {}}
        dataSources={[makeInspectorDataSource()]}
        variables={[makeVariable()]}
      />,
    );
    expect(screen.getByText('sum(main.amount)')).toBeInTheDocument();
  });

  it('flags a validation error for a non-aggregatable column', () => {
    renderWithIntl(
      <ExpressionBuilder
        value={{
          kind: 'aggregate',
          fn: 'sum',
          dataSourceId: 'main',
          column: 'full_name',
        }}
        onChange={() => {}}
        dataSources={[makeInspectorDataSource()]}
        variables={[makeVariable()]}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'This column cannot be aggregated.',
    );
  });

  it('switches the expression kind and emits a fresh default', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const onChange = vi.fn<(e: Expression) => void>();
    const { container } = renderWithIntl(
      <ExpressionBuilder
        value={{ kind: 'aggregate', fn: 'count', dataSourceId: 'main' }}
        onChange={onChange}
        dataSources={[makeInspectorDataSource()]}
        variables={[makeVariable({ name: 'total' })]}
      />,
    );
    // The first `.p-dropdown` is the expression-kind dropdown.
    await openDropdown(user, container, 0);
    await user.click(await screen.findByText('Variable reference'));

    expect(onChange).toHaveBeenCalledWith({
      kind: 'variable',
      variable: 'total',
    });
  });

  it('renders the field-ref sub-editor for a field expression', () => {
    renderWithIntl(
      <ExpressionBuilder
        value={{ kind: 'field', dataSourceId: 'main', column: 'amount' }}
        onChange={() => {}}
        dataSources={[makeInspectorDataSource()]}
        variables={[makeVariable()]}
      />,
    );
    expect(screen.getByText('main.amount')).toBeInTheDocument();
  });
});
