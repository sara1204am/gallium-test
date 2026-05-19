// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';

import { SubreportRenderer } from '../SubreportRenderer';
import { EMPTY_RENDER_DATA } from '../types';
import { makeSubreportElement, renderWithIntl } from './test-utils';

describe('SubreportRenderer', () => {
  it('renders the subreport placeholder with its referenced id', () => {
    renderWithIntl(
      <SubreportRenderer
        element={makeSubreportElement({ reportDefinitionId: 'rep-42' })}
        data={EMPTY_RENDER_DATA}
      />,
    );
    expect(screen.getByText('Subreport')).toBeInTheDocument();
    expect(screen.getByText('rep-42')).toBeInTheDocument();
  });

  it('shows the unbound message when no report is referenced', () => {
    renderWithIntl(
      <SubreportRenderer
        element={makeSubreportElement({ reportDefinitionId: ' ' })}
        data={EMPTY_RENDER_DATA}
      />,
    );
    expect(screen.getByText('No report selected')).toBeInTheDocument();
  });
});
