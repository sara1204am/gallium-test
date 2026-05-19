// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { ElementPalette, PALETTE_ITEMS } from '../palette';
import { renderWithProviders } from './test-utils';

/**
 * Mirrors the real designer's DndContext — a PointerSensor with a 4px
 * activation distance, so a click (no movement) does not start a drag and the
 * palette button's `onClick` fires.
 */
function PaletteHarness({ onAdd }: { onAdd: (t: string) => void }) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
  );
  return (
    <DndContext sensors={sensors}>
      <ElementPalette onAdd={onAdd} />
    </DndContext>
  );
}

function renderPalette(onAdd = vi.fn()) {
  renderWithProviders(<PaletteHarness onAdd={onAdd} />);
  return onAdd;
}

describe('ElementPalette', () => {
  it('renders an entry for every element type in the catalog', () => {
    renderPalette();
    for (const item of PALETTE_ITEMS) {
      expect(
        screen.getByTestId(`palette-item-${item.type}`),
      ).toBeInTheDocument();
    }
  });

  it('exposes the full nine-element catalog', () => {
    expect(PALETTE_ITEMS).toHaveLength(9);
    expect(PALETTE_ITEMS.map((i) => i.type)).toEqual([
      'label',
      'field',
      'table',
      'chart',
      'kpi',
      'image',
      'shape',
      'subreport',
      'pageBreak',
    ]);
  });

  it('calls onAdd with the element type when an item is clicked', async () => {
    const user = userEvent.setup();
    const onAdd = renderPalette();
    await user.click(screen.getByTestId('palette-item-chart'));
    expect(onAdd).toHaveBeenCalledWith('chart');
  });

  it('shows the drag hint and the section title', () => {
    renderPalette();
    expect(screen.getByText('Elements')).toBeInTheDocument();
    expect(
      screen.getByText('Drag an element onto a band.'),
    ).toBeInTheDocument();
  });
});
