// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';

import type { ReportElement } from '@ga10/shared';

import { ElementHost } from '../ElementHost';
import {
  makeChartElement,
  makeFieldElement,
  makeImageElement,
  makeKpiElement,
  makeLabelElement,
  makePageBreakElement,
  makeRenderData,
  makeShapeElement,
  makeSubreportElement,
  makeTableElement,
  renderWithIntl,
} from './test-utils';

describe('ElementHost', () => {
  it('dispatches a label element to the label renderer', () => {
    renderWithIntl(
      <ElementHost
        element={makeLabelElement({ text: 'Dispatched label' })}
        data={makeRenderData()}
      />,
    );
    expect(screen.getByTestId('rd-label')).toBeInTheDocument();
    expect(screen.getByText('Dispatched label')).toBeInTheDocument();
  });

  it('dispatches a text-aliased label to the label renderer', () => {
    renderWithIntl(
      <ElementHost
        element={makeLabelElement({ type: 'text', text: 'Aliased' })}
        data={makeRenderData()}
      />,
    );
    expect(screen.getByTestId('rd-label')).toHaveAttribute(
      'data-element-type',
      'text',
    );
  });

  it('dispatches each element variant to its renderer', () => {
    const cases: Array<[() => ReportElement, string]> = [
      [makeFieldElement, 'rd-field'],
      [makeTableElement, 'rd-table'],
      [makeChartElement, 'rd-chart'],
      [makeKpiElement, 'rd-kpi'],
      [makeImageElement, 'rd-image'],
      [makeShapeElement, 'rd-shape'],
      [makeSubreportElement, 'rd-subreport'],
      [makePageBreakElement, 'rd-pagebreak'],
    ];
    for (const [makeElement, testId] of cases) {
      const { unmount } = renderWithIntl(
        <ElementHost element={makeElement()} data={makeRenderData()} />,
      );
      expect(screen.getByTestId(testId)).toBeInTheDocument();
      unmount();
    }
  });

  it('defaults to the empty render data when none is supplied', () => {
    renderWithIntl(<ElementHost element={makeLabelElement({ text: 'No data' })} />);
    expect(screen.getByText('No data')).toBeInTheDocument();
  });
});
