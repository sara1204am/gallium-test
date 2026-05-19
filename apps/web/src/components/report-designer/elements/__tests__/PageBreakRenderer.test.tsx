// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';

import { PageBreakRenderer } from '../PageBreakRenderer';
import { EMPTY_RENDER_DATA } from '../types';
import { makePageBreakElement, renderWithIntl } from './test-utils';

describe('PageBreakRenderer', () => {
  it('renders a labelled marker in design mode', () => {
    renderWithIntl(
      <PageBreakRenderer
        element={makePageBreakElement()}
        data={EMPTY_RENDER_DATA}
        mode="design"
      />,
    );
    expect(screen.getByText('Page break')).toBeInTheDocument();
  });

  it('renders an invisible CSS break in preview mode', () => {
    renderWithIntl(
      <PageBreakRenderer
        element={makePageBreakElement()}
        data={EMPTY_RENDER_DATA}
        mode="preview"
      />,
    );
    const marker = screen.getByTestId('rd-pagebreak');
    expect(marker).toHaveStyle({ breakAfter: 'page' });
  });
});
