// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';

import { FieldRenderer } from '../FieldRenderer';
import { EMPTY_RENDER_DATA } from '../types';
import { makeFieldElement, makeRenderData, renderWithIntl } from './test-utils';

describe('FieldRenderer', () => {
  it('renders the bound column value from the detail row', () => {
    renderWithIntl(
      <FieldRenderer
        element={makeFieldElement({
          binding: { dataSourceId: 'main', column: 'full_name' },
        })}
        data={makeRenderData({ detailRow: { full_name: 'Grace Hopper' } })}
      />,
    );
    expect(screen.getByText('Grace Hopper')).toBeInTheDocument();
  });

  it('formats a currency column with the column-type default', () => {
    renderWithIntl(
      <FieldRenderer
        element={makeFieldElement({
          binding: { dataSourceId: 'main', column: 'amount' },
        })}
        data={makeRenderData({ detailRow: { amount: 1200 } })}
      />,
    );
    expect(screen.getByText('$1,200.00')).toBeInTheDocument();
  });

  it('honours an explicit format hint over the column default', () => {
    renderWithIntl(
      <FieldRenderer
        element={makeFieldElement({
          binding: { dataSourceId: 'main', column: 'amount' },
          format: 'integer',
        })}
        data={makeRenderData({ detailRow: { amount: 1200 } })}
      />,
    );
    expect(screen.getByText('1,200')).toBeInTheDocument();
  });

  it('resolves a variable binding from the variable table', () => {
    renderWithIntl(
      <FieldRenderer
        element={makeFieldElement({ binding: { variable: 'total' } })}
        data={makeRenderData()}
      />,
    );
    expect(screen.getByText('3')).toBeInTheDocument();
  });

  it('shows the binding descriptor placeholder when unbound in design mode', () => {
    renderWithIntl(
      <FieldRenderer
        element={makeFieldElement({
          binding: { dataSourceId: 'main', column: 'full_name' },
        })}
        data={EMPTY_RENDER_DATA}
        mode="design"
      />,
    );
    expect(screen.getByText('main.full_name')).toBeInTheDocument();
  });
});
