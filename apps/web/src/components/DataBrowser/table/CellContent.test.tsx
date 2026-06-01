// @vitest-environment jsdom
/**
 * `<CellContent>` inline-edit regression tests.
 *
 * Guards the blur-vs-key resolution bug: the editor commits on blur so that
 * clicking away saves, but Enter (commit) and Escape (cancel) must NOT also
 * trigger a second commit when the editor blurs on unmount. A `resolvedRef`
 * suppresses the redundant blur and is reset on focus so a fresh edit session
 * still commits on click-away.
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

function renderEditing(handlers: {
  onCommitEdit: (rowId: string, field: string) => Promise<void>;
  onCancelEdit: () => void;
}) {
  // editingCell is fixed so the editor stays mounted across Enter + blur — this
  // exercises the guard deterministically without relying on jsdom's
  // unmount-blur semantics.
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <CellContent
        row={row}
        col={col}
        rowId="1"
        editingCell={{ rowId: '1', field: 'name' }}
        editValue="Ana"
        setEditValue={() => {}}
        onStartEdit={() => {}}
        onCommitEdit={handlers.onCommitEdit}
        onCancelEdit={handlers.onCancelEdit}
        hasOnUpdate
      />
    </NextIntlClientProvider>,
  );
}

describe('CellContent inline edit', () => {
  it('Enter commits exactly once even when a blur follows', async () => {
    const user = userEvent.setup();
    const onCommitEdit = vi.fn().mockResolvedValue(undefined);
    const onCancelEdit = vi.fn();
    renderEditing({ onCommitEdit, onCancelEdit });

    const input = screen.getByRole('textbox');
    input.focus();
    await user.keyboard('{Enter}');
    fireEvent.blur(input); // the unmount-blur that would otherwise double-commit

    expect(onCommitEdit).toHaveBeenCalledTimes(1);
    expect(onCancelEdit).not.toHaveBeenCalled();
  });

  it('Escape cancels and never commits, even when a blur follows', async () => {
    const user = userEvent.setup();
    const onCommitEdit = vi.fn().mockResolvedValue(undefined);
    const onCancelEdit = vi.fn();
    renderEditing({ onCommitEdit, onCancelEdit });

    const input = screen.getByRole('textbox');
    input.focus();
    await user.keyboard('{Escape}');
    fireEvent.blur(input);

    expect(onCancelEdit).toHaveBeenCalledTimes(1);
    expect(onCommitEdit).not.toHaveBeenCalled();
  });

  it('click-away (blur without a key) commits once', () => {
    const onCommitEdit = vi.fn().mockResolvedValue(undefined);
    const onCancelEdit = vi.fn();
    renderEditing({ onCommitEdit, onCancelEdit });

    const input = screen.getByRole('textbox');
    input.focus();
    fireEvent.blur(input);

    expect(onCommitEdit).toHaveBeenCalledTimes(1);
  });

  it('re-focusing resets the guard so the next click-away commits again', async () => {
    const user = userEvent.setup();
    const onCommitEdit = vi.fn().mockResolvedValue(undefined);
    const onCancelEdit = vi.fn();
    renderEditing({ onCommitEdit, onCancelEdit });

    const input = screen.getByRole('textbox');
    input.focus();
    await user.keyboard('{Enter}'); // commit #1, guard set
    fireEvent.focus(input); // re-enter edit → guard reset
    fireEvent.blur(input); // genuine click-away → commit #2

    expect(onCommitEdit).toHaveBeenCalledTimes(2);
  });
});
