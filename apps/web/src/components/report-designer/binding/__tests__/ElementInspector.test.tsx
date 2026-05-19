// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { ReportElement } from '@ga10/shared';

import { ElementInspector } from '../ElementInspector';
import {
  makeChartElement,
  makeFieldElement,
  makeImageElement,
  makeKpiElement,
  makeLabelElement,
  makePageBreakElement,
  makeShapeElement,
  makeSubreportElement,
  makeTableElement,
  makeInspectorDataSource,
  makeVariable,
  renderWithIntl,
} from './test-utils';

const DS = [makeInspectorDataSource()];
const VARS = [makeVariable()];

describe('ElementInspector', () => {
  it('renders the label editor for a label element', () => {
    renderWithIntl(
      <ElementInspector
        element={makeLabelElement()}
        onChange={() => {}}
        dataSources={DS}
        variables={VARS}
      />,
    );
    expect(screen.getByText('Text content')).toBeInTheDocument();
  });

  it('renders the field editor with the binding picker', () => {
    renderWithIntl(
      <ElementInspector
        element={makeFieldElement()}
        onChange={() => {}}
        dataSources={DS}
        variables={VARS}
      />,
    );
    expect(screen.getByText('Value format')).toBeInTheDocument();
    expect(screen.getByText('Data source')).toBeInTheDocument();
  });

  it('renders the table columns editor for a table element', () => {
    renderWithIntl(
      <ElementInspector
        element={makeTableElement()}
        onChange={() => {}}
        dataSources={DS}
        variables={VARS}
      />,
    );
    expect(screen.getByText('Columns')).toBeInTheDocument();
  });

  it('renders the chart config editor for a chart element', () => {
    renderWithIntl(
      <ElementInspector
        element={makeChartElement()}
        onChange={() => {}}
        dataSources={DS}
        variables={VARS}
      />,
    );
    expect(screen.getByText('Chart type')).toBeInTheDocument();
  });

  it('renders the KPI editor for a KPI element', () => {
    renderWithIntl(
      <ElementInspector
        element={makeKpiElement()}
        onChange={() => {}}
        dataSources={DS}
        variables={VARS}
      />,
    );
    expect(screen.getByText('Caption')).toBeInTheDocument();
  });

  it('renders the image source editor for an image element', () => {
    renderWithIntl(
      <ElementInspector
        element={makeImageElement()}
        onChange={() => {}}
        dataSources={DS}
        variables={VARS}
      />,
    );
    expect(screen.getByText('Alt text')).toBeInTheDocument();
  });

  it('renders the shape editor for a shape element', () => {
    const { container } = renderWithIntl(
      <ElementInspector
        element={makeShapeElement()}
        onChange={() => {}}
        dataSources={DS}
        variables={VARS}
      />,
    );
    expect(
      container.querySelector('.ga10-rd-shape-props-editor'),
    ).toBeInTheDocument();
  });

  it('renders the subreport editor for a subreport element', () => {
    renderWithIntl(
      <ElementInspector
        element={makeSubreportElement()}
        onChange={() => {}}
        dataSources={DS}
        variables={VARS}
        availableReports={[{ id: 'rep-1', name: 'Other report' }]}
      />,
    );
    expect(screen.getByText('Referenced report')).toBeInTheDocument();
  });

  it('renders the style editor for a styleable element', () => {
    renderWithIntl(
      <ElementInspector
        element={makeLabelElement()}
        onChange={() => {}}
        dataSources={DS}
        variables={VARS}
      />,
    );
    expect(screen.getByText('Appearance')).toBeInTheDocument();
  });

  it('omits the style editor for a page break', () => {
    renderWithIntl(
      <ElementInspector
        element={makePageBreakElement()}
        onChange={() => {}}
        dataSources={DS}
        variables={VARS}
      />,
    );
    expect(screen.queryByText('Appearance')).not.toBeInTheDocument();
  });

  it('forwards a property change through onChange', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn<(p: Partial<ReportElement>) => void>();
    renderWithIntl(
      <ElementInspector
        element={makeLabelElement({ text: 'Hi' })}
        onChange={onChange}
        dataSources={DS}
        variables={VARS}
      />,
    );
    const textarea = screen.getByLabelText('Text content');
    await user.type(textarea, '!');
    expect(onChange).toHaveBeenCalled();
  });
});
