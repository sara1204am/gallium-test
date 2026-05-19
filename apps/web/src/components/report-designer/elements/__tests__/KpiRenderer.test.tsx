// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';

import { KpiRenderer } from '../KpiRenderer';
import { EMPTY_RENDER_DATA } from '../types';
import { makeKpiElement, makeRenderData, renderWithIntl } from './test-utils';

describe('KpiRenderer', () => {
  it('renders the variable-bound metric value and caption', () => {
    renderWithIntl(
      <KpiRenderer
        element={makeKpiElement({
          binding: { variable: 'total' },
          label: 'Beneficiaries',
        })}
        data={makeRenderData()}
      />,
    );
    expect(screen.getByTestId('rd-kpi-value')).toHaveTextContent('3');
    expect(screen.getByText('Beneficiaries')).toBeInTheDocument();
  });

  it('formats the value with the format hint', () => {
    renderWithIntl(
      <KpiRenderer
        element={makeKpiElement({
          binding: { dataSourceId: 'main', column: 'amount' },
          format: 'currency',
        })}
        data={makeRenderData({ detailRow: { amount: 1500 } })}
      />,
    );
    expect(screen.getByText('$1,500.00')).toBeInTheDocument();
  });

  it('shows a dash when the metric is unresolved in preview mode', () => {
    renderWithIntl(
      <KpiRenderer
        element={makeKpiElement({ binding: { variable: 'total' } })}
        data={EMPTY_RENDER_DATA}
        mode="preview"
      />,
    );
    expect(screen.getByTestId('rd-kpi-value')).toHaveTextContent('—');
  });
});
