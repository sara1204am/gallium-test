// @vitest-environment jsdom
//
// GA10 TASK 3 — RTL tests for `TableColumnsPanel`.
//
// Coverage:
//  1. Renders existing columns + the add row.
//  2. Add path: empty name surfaces an error; valid add calls `onColumnsChange`.
//  3. Delete with no linked fields confirms immediately (no dialog).
//  4. Delete with linked fields shows the ConfirmDialog.
//  5. Type-change with linked fields shows the ConfirmDialog.

import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { FieldElement, TableColumnDef } from '@ga10/shared';
import { TableColumnsPanel } from './TableColumnsPanel';
import { renderWithProviders } from '../__tests__/test-utils';

const FIELDS: FieldElement[] = [
  { type: 'text', key: 'first_name', label: 'forms.first_name' },
  { type: 'text', key: 'last_name', label: 'forms.last_name' },
];

const COLUMNS_NO_LINKS: TableColumnDef[] = [
  { id: 'col-1', name: 'Notes', type: 'text', linkedFieldKeys: [] },
];

const COLUMNS_WITH_LINKS: TableColumnDef[] = [
  {
    id: 'col-1',
    name: 'Full Name',
    type: 'text',
    linkedFieldKeys: ['first_name', 'last_name'],
  },
];

describe('TableColumnsPanel', () => {
  it('renders the section heading, add row, and any existing columns', () => {
    renderWithProviders(
      <TableColumnsPanel
        columns={COLUMNS_NO_LINKS}
        fields={FIELDS}
        onColumnsChange={vi.fn()}
      />,
    );
    expect(screen.getByRole('heading', { name: /columns/i })).toBeInTheDocument();
    // Add-row + per-column row each have a name input → at least two textboxes.
    expect(screen.getAllByRole('textbox').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole('button', { name: /add/i })).toBeInTheDocument();
    expect(screen.getByDisplayValue('Notes')).toBeInTheDocument();
  });

  it('shows an error when adding with an empty name and does not call onColumnsChange', async () => {
    const user = userEvent.setup();
    const onColumnsChange = vi.fn();
    renderWithProviders(
      <TableColumnsPanel
        columns={[]}
        fields={FIELDS}
        onColumnsChange={onColumnsChange}
      />,
    );
    await user.click(screen.getByRole('button', { name: /add/i }));
    expect(onColumnsChange).not.toHaveBeenCalled();
    expect(screen.getByText(/name is required|required/i)).toBeInTheDocument();
  });

  it('appends a column when the name is valid', async () => {
    const user = userEvent.setup();
    const onColumnsChange = vi.fn();
    renderWithProviders(
      <TableColumnsPanel
        columns={[]}
        fields={FIELDS}
        onColumnsChange={onColumnsChange}
      />,
    );
    const nameInputs = screen.getAllByRole('textbox');
    await user.type(nameInputs[0]!, 'Region');
    await user.click(screen.getByRole('button', { name: /add/i }));
    expect(onColumnsChange).toHaveBeenCalledTimes(1);
    const next = onColumnsChange.mock.calls[0]?.[0] as TableColumnDef[];
    expect(next).toHaveLength(1);
    expect(next[0]?.name).toBe('Region');
  });

  it('deletes immediately when the column has no linked fields', async () => {
    const user = userEvent.setup();
    const onColumnsChange = vi.fn();
    const onUnlinkFields = vi.fn();
    renderWithProviders(
      <TableColumnsPanel
        columns={COLUMNS_NO_LINKS}
        fields={FIELDS}
        onColumnsChange={onColumnsChange}
        onUnlinkFields={onUnlinkFields}
      />,
    );
    const row = screen.getByTestId('fe-column-row-col-1');
    await user.click(within(row).getByRole('button', { name: /delete/i }));
    expect(onColumnsChange).toHaveBeenCalledTimes(1);
    expect((onColumnsChange.mock.calls[0]?.[0] as TableColumnDef[])).toEqual([]);
    expect(onUnlinkFields).not.toHaveBeenCalled();
  });

  it('opens the warning dialog when deleting a column with linked fields', async () => {
    const user = userEvent.setup();
    const onColumnsChange = vi.fn();
    const onUnlinkFields = vi.fn();
    renderWithProviders(
      <TableColumnsPanel
        columns={COLUMNS_WITH_LINKS}
        fields={FIELDS}
        onColumnsChange={onColumnsChange}
        onUnlinkFields={onUnlinkFields}
      />,
    );
    const row = screen.getByTestId('fe-column-row-col-1');
    await user.click(within(row).getByRole('button', { name: /delete/i }));
    // Dialog is open — no commit yet.
    expect(onColumnsChange).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    // Confirm → commit + cascade.
    await user.click(screen.getByRole('button', { name: /confirm/i }));
    expect(onColumnsChange).toHaveBeenCalledTimes(1);
    expect(onUnlinkFields).toHaveBeenCalledWith(['first_name', 'last_name']);
  });

  it('opens the warning dialog when changing the type of a column with linked fields', async () => {
    const user = userEvent.setup();
    const onColumnsChange = vi.fn();
    renderWithProviders(
      <TableColumnsPanel
        columns={COLUMNS_WITH_LINKS}
        fields={FIELDS}
        onColumnsChange={onColumnsChange}
      />,
    );
    // Open the per-row type dropdown and pick a different value.
    const row = screen.getByTestId('fe-column-row-col-1');
    // PrimeReact Dropdown renders a div with role=combobox/listbox depending
    // on version; the safest interaction is clicking the visible value, then
    // the option text.
    const dropdownButtons = within(row).getAllByRole('button');
    // The trash button is one of these; the dropdown trigger is the other.
    // Identify the dropdown trigger by clicking the one that is not labelled
    // "delete".
    const dropdownTrigger = dropdownButtons.find(
      (b) => !/delete/i.test(b.getAttribute('aria-label') ?? ''),
    );
    expect(dropdownTrigger).toBeDefined();
    await user.click(dropdownTrigger!);
    // Pick "number".
    const numberOption = await screen.findByText(/^number$/i);
    await user.click(numberOption);
    // Dialog is open — no commit yet.
    expect(onColumnsChange).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    // Confirm → commit.
    await user.click(screen.getByRole('button', { name: /confirm/i }));
    expect(onColumnsChange).toHaveBeenCalledTimes(1);
  });
});
