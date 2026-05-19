// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';

import { TableRenderer } from '../TableRenderer';
import { makeTableElement, makeRenderData, renderWithIntl } from './test-utils';

describe('TableRenderer', () => {
  it('renders a header per configured column', () => {
    renderWithIntl(
      <TableRenderer
        element={makeTableElement()}
        data={makeRenderData()}
      />,
    );
    expect(screen.getByText('Name')).toBeInTheDocument();
    expect(screen.getByText('Amount')).toBeInTheDocument();
  });

  it('renders one body row per data-source row', () => {
    renderWithIntl(
      <TableRenderer
        element={makeTableElement()}
        data={makeRenderData()}
      />,
    );
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument();
    expect(screen.getByText('Alan Turing')).toBeInTheDocument();
    expect(screen.getByText('Grace Hopper')).toBeInTheDocument();
  });

  it('formats currency cells from the column metadata', () => {
    renderWithIntl(
      <TableRenderer
        element={makeTableElement()}
        data={makeRenderData()}
      />,
    );
    expect(screen.getByText('$1,200.00')).toBeInTheDocument();
  });

  it('shows the no-columns state when columns are empty', () => {
    renderWithIntl(
      <TableRenderer
        element={makeTableElement({ columns: [] })}
        data={makeRenderData()}
      />,
    );
    expect(
      screen.getByText('No columns configured'),
    ).toBeInTheDocument();
  });
});
