// @vitest-environment jsdom
//
// GA10 TASK 3 — RTL tests for the form-engine editor's left-panel TabView.
// The test focuses on the "Fields" / "Columns" tab strip Agent I introduced
// in FormEngineEditor; the heavy lifting inside the Columns tab is
// validated independently by `TableColumnsPanel.test.tsx` (Agent H).

import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EditorInner } from './FormEngineEditor';
import { makeWorkbenchForm, renderWithProviders } from '../__tests__/test-utils';

// Stub the Columns panel — its rich internals depend on i18n keys owned by
// Agent H's slice and are exercised by its own RTL spec. The editor test
// only needs to assert the tab header switches the rendered panel.
vi.mock('./TableColumnsPanel', () => ({
  TableColumnsPanel: ({ columns }: { columns: unknown[] }) => (
    <div data-testid="fe-columns-panel-stub">columns:{columns.length}</div>
  ),
}));

describe('FormEngineEditor — left-panel tabs', () => {
  it('renders the "Fields" and "Columns" tab headers', () => {
    renderWithProviders(
      <EditorInner form={makeWorkbenchForm()} catalogsOverride={[]} />,
    );
    expect(screen.getByRole('tab', { name: 'Fields' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Columns' })).toBeInTheDocument();
  });

  it('shows the Fields content (search + add menu) by default', () => {
    renderWithProviders(
      <EditorInner form={makeWorkbenchForm()} catalogsOverride={[]} />,
    );
    expect(screen.getByLabelText('Search fields')).toBeInTheDocument();
    expect(screen.queryByTestId('fe-columns-panel-stub')).toBeNull();
  });

  it('renders TableColumnsPanel when the Columns tab is selected', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <EditorInner form={makeWorkbenchForm()} catalogsOverride={[]} />,
    );
    await user.click(screen.getByRole('tab', { name: 'Columns' }));
    expect(screen.getByTestId('fe-columns-panel-stub')).toBeInTheDocument();
  });
});
