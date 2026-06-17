// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CommandPalette, type PaletteCommand } from './CommandPalette';

afterEach(() => cleanup());

function setup(extra: Partial<PaletteCommand>[] = []) {
  const saveRun = vi.fn();
  const undoRun = vi.fn();
  const onHide = vi.fn();
  const commands: PaletteCommand[] = [
    { id: 'save', label: 'Save', run: saveRun },
    { id: 'undo', label: 'Undo', run: undoRun },
    ...extra.map((e, i) => ({ id: `x${i}`, label: e.label ?? `Cmd ${i}`, run: e.run ?? vi.fn() })),
  ];
  render(
    <CommandPalette visible onHide={onHide} commands={commands} placeholder="Type a command…" emptyText="No matching commands" />,
  );
  return { saveRun, undoRun, onHide };
}

describe('CommandPalette (#5 / phase 3B)', () => {
  it('lists all commands when the query is empty', () => {
    setup();
    expect(screen.getByText('Save')).toBeInTheDocument();
    expect(screen.getByText('Undo')).toBeInTheDocument();
  });

  it('filters commands by the typed query', async () => {
    setup();
    await userEvent.type(screen.getByLabelText('Type a command…'), 'und');
    expect(screen.queryByText('Save')).not.toBeInTheDocument();
    expect(screen.getByText('Undo')).toBeInTheDocument();
  });

  it('runs a command on click and closes', async () => {
    const { undoRun, onHide } = setup();
    await userEvent.click(screen.getByText('Undo'));
    expect(undoRun).toHaveBeenCalledOnce();
    expect(onHide).toHaveBeenCalled();
  });

  it('runs the active command on Enter', async () => {
    const { saveRun } = setup();
    const input = screen.getByLabelText('Type a command…');
    await userEvent.type(input, 'sav{Enter}');
    expect(saveRun).toHaveBeenCalledOnce();
  });

  it('shows the empty text when nothing matches', async () => {
    setup();
    await userEvent.type(screen.getByLabelText('Type a command…'), 'zzzzz');
    expect(screen.getByText('No matching commands')).toBeInTheDocument();
  });
});
