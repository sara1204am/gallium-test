// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';

import { LabelRenderer } from '../LabelRenderer';
import { EMPTY_RENDER_DATA } from '../types';
import { makeLabelElement, makeRenderData, renderWithIntl } from './test-utils';

describe('LabelRenderer', () => {
  it('renders literal text', () => {
    renderWithIntl(
      <LabelRenderer
        element={makeLabelElement({ text: 'Quarterly report' })}
        data={EMPTY_RENDER_DATA}
      />,
    );
    expect(screen.getByText('Quarterly report')).toBeInTheDocument();
  });

  it('interpolates {{column}} tokens against the detail row', () => {
    renderWithIntl(
      <LabelRenderer
        element={makeLabelElement({ text: 'Name: {{full_name}}' })}
        data={makeRenderData({ detailRow: { full_name: 'Ada Lovelace' } })}
      />,
    );
    expect(screen.getByText('Name: Ada Lovelace')).toBeInTheDocument();
  });

  it('leaves unknown tokens untouched', () => {
    renderWithIntl(
      <LabelRenderer
        element={makeLabelElement({ text: 'X: {{missing}}' })}
        data={makeRenderData({ detailRow: { full_name: 'Ada' } })}
      />,
    );
    expect(screen.getByText('X: {{missing}}')).toBeInTheDocument();
  });

  it('resolves an i18n key for the label text', () => {
    renderWithIntl(
      <LabelRenderer
        element={makeLabelElement({ text: 'common.save' })}
        data={EMPTY_RENDER_DATA}
      />,
    );
    expect(screen.getByText('Save')).toBeInTheDocument();
  });

  it('shows a placeholder for an empty label in design mode', () => {
    renderWithIntl(
      <LabelRenderer
        element={makeLabelElement({ text: '' })}
        data={EMPTY_RENDER_DATA}
        mode="design"
      />,
    );
    expect(screen.getByText('Empty label')).toBeInTheDocument();
  });
});
