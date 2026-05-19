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
import { renderHook, act } from '@testing-library/react';
import { ReportCanvasView } from '../canvas';
import { useReportCanvas } from '../useReportCanvas';
import { makeCanvas, makeCanvasWithElement, renderWithProviders } from './test-utils';

function Harness({
  withElement = false,
  selectedElementId = null,
  onSelect = vi.fn(),
}: {
  withElement?: boolean;
  selectedElementId?: string | null;
  onSelect?: ReturnType<typeof vi.fn>;
}) {
  const initial = withElement ? makeCanvasWithElement() : makeCanvas();
  return (
    <DndHarness>
      <CanvasWithController
        initial={initial}
        selectedElementId={selectedElementId}
        onSelect={onSelect}
      />
    </DndHarness>
  );
}

/** Mirrors the designer's DndContext — a PointerSensor with a 4px activation
 *  distance so a click (no movement) does not start a drag. */
function DndHarness({ children }: { children: React.ReactNode }) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
  );
  return <DndContext sensors={sensors}>{children}</DndContext>;
}

function CanvasWithController({
  initial,
  selectedElementId,
  onSelect,
}: {
  initial: ReturnType<typeof makeCanvas>;
  selectedElementId: string | null;
  onSelect: ReturnType<typeof vi.fn>;
}) {
  const controller = useReportCanvas(initial);
  return (
    <ReportCanvasView
      controller={controller}
      columnsBySource={{}}
      dataSources={[]}
      selectedElementId={selectedElementId}
      onSelectElement={onSelect}
    />
  );
}

describe('ReportCanvasView', () => {
  it('renders all five JasperReports-style bands', () => {
    renderWithProviders(<Harness />);
    for (const kind of [
      'title',
      'pageHeader',
      'detail',
      'summary',
      'pageFooter',
    ]) {
      expect(
        screen.getByTestId(`canvas-band-${kind}`),
      ).toBeInTheDocument();
    }
  });

  it('shows the empty-band hint when a band has no elements', () => {
    renderWithProviders(<Harness />);
    expect(screen.getAllByText('Drop elements here')).toHaveLength(5);
  });

  it('renders an element host for each element in a band', () => {
    renderWithProviders(<Harness withElement />);
    expect(
      screen.getByTestId('canvas-element-11111111-1111-4111-8111-111111111111'),
    ).toBeInTheDocument();
    // The host delegates to the RD-2 label renderer, which draws the text.
    expect(screen.getByText('Report title')).toBeInTheDocument();
  });

  it('selects an element when its box is clicked', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    renderWithProviders(
      <Harness withElement onSelect={onSelect} />,
    );
    await user.click(
      screen.getByRole('button', { name: 'label element' }),
    );
    expect(onSelect).toHaveBeenCalledWith({
      bandKind: 'title',
      elementId: '11111111-1111-4111-8111-111111111111',
    });
  });

  it('shows the remove + resize affordances only on the selected element', () => {
    renderWithProviders(
      <Harness
        withElement
        selectedElementId="11111111-1111-4111-8111-111111111111"
      />,
    );
    expect(
      screen.getByTestId('resize-handle-11111111-1111-4111-8111-111111111111'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Remove element' }),
    ).toBeInTheDocument();
  });
});

describe('useReportCanvas', () => {
  it('adds an element to a band and marks the canvas dirty', () => {
    const { result } = renderHook(() => useReportCanvas(makeCanvas()));
    expect(result.current.dirty).toBe(false);
    act(() => {
      result.current.addElement('detail', 'table');
    });
    const detail = result.current.canvas.bands.find((b) => b.kind === 'detail');
    expect(detail?.elements).toHaveLength(1);
    expect(detail?.elements[0]?.type).toBe('table');
    expect(result.current.dirty).toBe(true);
  });

  it('moves an element between bands preserving its identity', () => {
    const { result } = renderHook(() =>
      useReportCanvas(makeCanvasWithElement()),
    );
    const id = '11111111-1111-4111-8111-111111111111';
    act(() => {
      result.current.moveElementToBand(
        { bandKind: 'title', elementId: id },
        'summary',
      );
    });
    const title = result.current.canvas.bands.find((b) => b.kind === 'title');
    const summary = result.current.canvas.bands.find(
      (b) => b.kind === 'summary',
    );
    expect(title?.elements).toHaveLength(0);
    expect(summary?.elements[0]?.id).toBe(id);
  });

  it('updates band height and clamps to a minimum', () => {
    const { result } = renderHook(() => useReportCanvas(makeCanvas()));
    act(() => {
      result.current.setBandHeight('detail', 200);
    });
    expect(
      result.current.canvas.bands.find((b) => b.kind === 'detail')?.height,
    ).toBe(200);
    act(() => {
      result.current.setBandHeight('detail', -10);
    });
    expect(
      result.current.canvas.bands.find((b) => b.kind === 'detail')?.height,
    ).toBe(8);
  });

  it('replaceCanvas resets the dirty flag', () => {
    const { result } = renderHook(() => useReportCanvas(makeCanvas()));
    act(() => {
      result.current.addElement('title', 'label');
    });
    expect(result.current.dirty).toBe(true);
    act(() => {
      result.current.replaceCanvas(makeCanvas());
    });
    expect(result.current.dirty).toBe(false);
  });
});
