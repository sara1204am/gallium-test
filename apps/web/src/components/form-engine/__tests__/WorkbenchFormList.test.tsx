// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { WorkbenchFormList } from '../workbench/WorkbenchFormList';
import { makeWorkbenchForm, renderWithProviders } from './test-utils';

const forms = [
  makeWorkbenchForm({
    id: 'wf-1',
    formId: 'intake_form',
    title: 'Intake Form',
    role: 'data-collection',
  }),
  makeWorkbenchForm({
    id: 'wf-2',
    formId: 'closing_report',
    title: 'Closing Report',
    role: 'data-collection',
  }),
  makeWorkbenchForm({
    id: 'wf-cf',
    formId: 'component_common_fields',
    title: 'General Information',
    role: 'common-fields',
    uid: 'ffff0000',
  }),
];

describe('WorkbenchFormList', () => {
  it('renders every form row', () => {
    renderWithProviders(
      <WorkbenchFormList forms={forms} selectedFormId={null} onSelect={() => {}} />,
    );
    expect(screen.getByText('Intake Form')).toBeInTheDocument();
    expect(screen.getByText('Closing Report')).toBeInTheDocument();
    expect(screen.getByText('General Information')).toBeInTheDocument();
  });

  it('pins the common-fields form to the top', () => {
    renderWithProviders(
      <WorkbenchFormList forms={forms} selectedFormId={null} onSelect={() => {}} />,
    );
    const titles = screen
      .getAllByText(/Intake Form|Closing Report|General Information/)
      .map((n) => n.textContent);
    expect(titles[0]).toBe('General Information');
  });

  it('filters by search query', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <WorkbenchFormList forms={forms} selectedFormId={null} onSelect={() => {}} />,
    );
    await user.type(screen.getByRole('searchbox'), 'closing');
    expect(screen.getByText('Closing Report')).toBeInTheDocument();
    expect(screen.queryByText('Intake Form')).not.toBeInTheDocument();
    // common-fields stays pinned regardless of search
    expect(screen.getByText('General Information')).toBeInTheDocument();
  });

  it('calls onSelect when a row is clicked', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    renderWithProviders(
      <WorkbenchFormList
        forms={forms}
        selectedFormId={null}
        onSelect={onSelect}
      />,
    );
    await user.click(screen.getByText('Intake Form'));
    expect(onSelect).toHaveBeenCalledWith('wf-1');
  });

  it('offers delete only for non-common-fields forms', () => {
    const onDelete = vi.fn();
    renderWithProviders(
      <WorkbenchFormList
        forms={forms}
        selectedFormId={null}
        onSelect={() => {}}
        onDelete={onDelete}
      />,
    );
    // 2 data-collection forms get a delete button; the common-fields one does not.
    expect(
      screen.getAllByRole('button', { name: /Delete form/ }),
    ).toHaveLength(2);
  });

  it('shows the empty state when there are no forms', () => {
    renderWithProviders(
      <WorkbenchFormList forms={[]} selectedFormId={null} onSelect={() => {}} />,
    );
    expect(screen.getByText(/No forms yet/)).toBeInTheDocument();
  });
});
