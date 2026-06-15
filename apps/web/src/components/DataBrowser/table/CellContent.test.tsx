// @vitest-environment jsdom
/**
 * `<CellContent>` inline-edit regression tests.
 *
 * Editing is self-contained: clicking the cell opens the editor (seeded with the
 * current value); Enter / blur commit once, Escape cancels. The `resolvedRef`
 * guard ensures the unmount-blur after Enter/Escape never double-commits.
 */

import { describe, expect, it, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import enMessages from '../../../../messages/en.json';
import type { BrowserColumn, Row } from '../types';
import { CellContent } from './CellContent';

afterEach(() => cleanup());

const col: BrowserColumn = { key: 'name', header: 'Name', editable: true, editType: 'text' };
const row: Row = { id: '1', name: 'Ana' };

function renderCell(onCommitEdit: (rowId: string, field: string, value: string) => Promise<void> | void) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <CellContent row={row} col={col} rowId="1" onCommitEdit={onCommitEdit} hasOnUpdate />
    </NextIntlClientProvider>,
  );
}

describe('CellContent inline edit', () => {
  it('clicking the cell opens the editor seeded with the current value', async () => {
    const user = userEvent.setup();
    renderCell(vi.fn());
    await user.click(screen.getByRole('button', { name: 'Ana' }));
    expect(screen.getByRole('textbox')).toHaveValue('Ana');
  });

  it('Enter commits the edited value exactly once (no double-commit on blur)', async () => {
    const user = userEvent.setup();
    const onCommitEdit = vi.fn().mockResolvedValue(undefined);
    renderCell(onCommitEdit);

    await user.click(screen.getByRole('button', { name: 'Ana' }));
    const input = screen.getByRole('textbox');
    await user.clear(input);
    await user.type(input, 'Bob');
    await user.keyboard('{Enter}');
    fireEvent.blur(input); // the unmount-blur that would otherwise double-commit

    expect(onCommitEdit).toHaveBeenCalledTimes(1);
    expect(onCommitEdit).toHaveBeenCalledWith('1', 'name', 'Bob');
  });

  it('Escape cancels and never commits', async () => {
    const user = userEvent.setup();
    const onCommitEdit = vi.fn().mockResolvedValue(undefined);
    renderCell(onCommitEdit);

    await user.click(screen.getByRole('button', { name: 'Ana' }));
    await user.keyboard('{Escape}');

    expect(onCommitEdit).not.toHaveBeenCalled();
    // editor closed → back to the editable cell button
    expect(screen.getByRole('button', { name: 'Ana' })).toBeInTheDocument();
  });

  it('click-away (blur without a key) commits once', async () => {
    const user = userEvent.setup();
    const onCommitEdit = vi.fn().mockResolvedValue(undefined);
    renderCell(onCommitEdit);

    await user.click(screen.getByRole('button', { name: 'Ana' }));
    fireEvent.blur(screen.getByRole('textbox'));

    expect(onCommitEdit).toHaveBeenCalledTimes(1);
  });
});
