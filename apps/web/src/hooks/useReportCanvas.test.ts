// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { CanvasElement, CanvasZone } from '@ga10/shared';
import { useReportCanvas } from './useReportCanvas';

function el(id: string): CanvasElement {
  return { id, type: 'text', x: 0, y: 0, w: 50, h: 20, locked: false, visible: true, props: {} };
}

describe('useReportCanvas — undo/selection (C-11)', () => {
  it('does NOT push a selection change onto the undo stack', () => {
    const { result } = renderHook(() => useReportCanvas());
    expect(result.current.canUndo).toBe(false);
    act(() => result.current.dispatch({ type: 'SET_SELECTION', elementIds: ['x'] }));
    // Selection is transient — no history entry created.
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canvasState.selectedElementIds).toEqual(['x']);
  });

  it('MOVE_ELEMENT to the SAME position is a no-op (no history, redo preserved)', () => {
    const { result } = renderHook(() => useReportCanvas());
    const pageId = result.current.canvasState.pages[0]!.id;
    act(() => result.current.dispatch({ type: 'ADD_ELEMENT', pageId, element: el('a') }));      // edit 1
    act(() => result.current.dispatch({ type: 'MOVE_ELEMENT', pageId, elementId: 'a', x: 50, y: 50 })); // edit 2
    act(() => result.current.dispatch({ type: 'UNDO' }));   // 'a' back at (0,0); redo now available
    expect(result.current.canRedo).toBe(true);
    // A click reported as a zero-distance drag: re-issue a move to 'a's CURRENT (0,0).
    act(() => result.current.dispatch({ type: 'MOVE_ELEMENT', pageId, elementId: 'a', x: 0, y: 0 }));
    // Must NOT push history nor wipe the redo stack.
    expect(result.current.canRedo).toBe(true);
    // Redo still re-applies the real move.
    act(() => result.current.dispatch({ type: 'REDO' }));
    expect(result.current.canvasState.pages[0]!.elements.find((e) => e.id === 'a')!.x).toBe(50);
  });

  it('SELECT_PAGE is transient — switching pages never touches the undo/redo stack', () => {
    const { result } = renderHook(() => useReportCanvas());
    const pageId = result.current.canvasState.pages[0]!.id;
    act(() => result.current.dispatch({ type: 'ADD_ELEMENT', pageId, element: el('a') }));
    act(() => result.current.dispatch({ type: 'UNDO' }));
    expect(result.current.canRedo).toBe(true);
    act(() => result.current.dispatch({ type: 'SELECT_PAGE', pageId }));
    // Navigation must not clear redo (the previous bug) nor add an undo entry.
    expect(result.current.canRedo).toBe(true);
    expect(result.current.canUndo).toBe(false);
  });

  it('SELECT_ALL selects every element on the page (no history)', () => {
    const { result } = renderHook(() => useReportCanvas());
    const pageId = result.current.canvasState.pages[0]!.id;
    act(() => result.current.dispatch({ type: 'ADD_ELEMENT', pageId, element: el('a') }));
    act(() => result.current.dispatch({ type: 'ADD_ELEMENT', pageId, element: el('b') }));
    act(() => result.current.dispatch({ type: 'SELECT_ALL', pageId }));
    expect([...result.current.canvasState.selectedElementIds].sort()).toEqual(['a', 'b']);
  });

  it('aligns elements inside the header zone (not a no-op) — C-11 rest', () => {
    const initial = {
      schemaVersion: 1 as const,
      pages: [{ id: 'p1', size: 'A4' as const, orientation: 'portrait' as const, margins: { top: 0, right: 0, bottom: 0, left: 0 }, elements: [] }],
      selectedPageId: 'p1',
      selectedElementIds: [],
      header: { enabled: true, height: 40, elements: [el('a'), { ...el('b'), x: 100 }] },
    };
    const { result } = renderHook(() => useReportCanvas(initial));
    act(() => result.current.dispatch({ type: 'ALIGN_ELEMENTS', pageId: '__header__', elementIds: ['a', 'b'], alignment: 'left' }));
    const zoneEls = result.current.canvasState.header!.elements;
    // Both align to the selection's left edge (x = 0) — proving the op reached the zone.
    expect(zoneEls.find((e) => e.id === 'a')!.x).toBe(0);
    expect(zoneEls.find((e) => e.id === 'b')!.x).toBe(0);
  });

  it('REPLACE_CANVAS swaps the whole canvas and is undoable (copilot apply)', () => {
    const { result } = renderHook(() => useReportCanvas());
    const pageId = result.current.canvasState.pages[0]!.id;
    act(() => result.current.dispatch({ type: 'ADD_ELEMENT', pageId, element: el('orig') }));
    const replacement = {
      schemaVersion: 1 as const,
      pages: [{ id: 'np', size: 'A4' as const, orientation: 'portrait' as const, margins: { top: 40, right: 40, bottom: 40, left: 40 }, elements: [el('fromCopilot')] }],
      selectedPageId: 'np', selectedElementIds: [],
    };
    act(() => result.current.dispatch({ type: 'REPLACE_CANVAS', canvas: replacement }));
    expect(result.current.canvasState.pages[0]!.elements.map((e) => e.id)).toEqual(['fromCopilot']);
    expect(result.current.canUndo).toBe(true);
    act(() => result.current.dispatch({ type: 'UNDO' }));
    expect(result.current.canvasState.pages.find((p) => p.id === pageId)!.elements.map((e) => e.id)).toEqual(['orig']);
  });

  it('REORDER_ELEMENT moves an element to a target z-order index (C-11 layers drag)', () => {
    const { result } = renderHook(() => useReportCanvas());
    const pageId = result.current.canvasState.pages[0]!.id;
    act(() => result.current.dispatch({ type: 'ADD_ELEMENT', pageId, element: el('a') }));
    act(() => result.current.dispatch({ type: 'ADD_ELEMENT', pageId, element: el('b') }));
    act(() => result.current.dispatch({ type: 'ADD_ELEMENT', pageId, element: el('c') }));
    // Move 'a' (index 0) to the top (index 2) → order becomes b, c, a.
    act(() => result.current.dispatch({ type: 'REORDER_ELEMENT', pageId, elementId: 'a', toIndex: 2 }));
    const ids = result.current.canvasState.pages.find((p) => p.id === pageId)!.elements.map((e) => e.id);
    expect(ids).toEqual(['b', 'c', 'a']);
  });

  it('undo reverts the last EDIT, not a selection change', () => {
    const { result } = renderHook(() => useReportCanvas());
    const pageId = result.current.canvasState.pages[0]!.id;
    act(() => result.current.dispatch({ type: 'ADD_ELEMENT', pageId, element: el('a') }));
    act(() => result.current.dispatch({ type: 'SET_SELECTION', elementIds: ['a'] }));
    act(() => result.current.dispatch({ type: 'UNDO' }));
    const page = result.current.canvasState.pages.find((p) => p.id === pageId);
    // The element add was undone — selection changes never entered history.
    expect(page?.elements.find((e) => e.id === 'a')).toBeUndefined();
  });
});

function sigEl(id: string): CanvasElement {
  return { id, type: 'docuseal-signature', x: 0, y: 0, w: 180, h: 70, locked: false, visible: true, props: {} };
}

describe('useReportCanvas — DocuSeal signature is unique', () => {
  it('ADD_ELEMENT ignores a second docuseal-signature', () => {
    const { result } = renderHook(() => useReportCanvas());
    const pageId = result.current.canvasState.pages[0]!.id;
    act(() => result.current.dispatch({ type: 'ADD_ELEMENT', pageId, element: sigEl('s1') }));
    act(() => result.current.dispatch({ type: 'ADD_ELEMENT', pageId, element: sigEl('s2') }));
    const sigs = result.current.canvasState.pages[0]!.elements.filter((e) => e.type === 'docuseal-signature');
    expect(sigs.map((e) => e.id)).toEqual(['s1']);
  });

  it('DUPLICATE_ELEMENT is a no-op for the signature field', () => {
    const { result } = renderHook(() => useReportCanvas());
    const pageId = result.current.canvasState.pages[0]!.id;
    act(() => result.current.dispatch({ type: 'ADD_ELEMENT', pageId, element: sigEl('s1') }));
    act(() => result.current.dispatch({ type: 'DUPLICATE_ELEMENT', pageId, elementId: 's1' }));
    const sigs = result.current.canvasState.pages[0]!.elements.filter((e) => e.type === 'docuseal-signature');
    expect(sigs).toHaveLength(1);
  });
});

function presetZone(presetId: string): CanvasZone {
  return { enabled: true, height: 60, elements: [
    { id: 'h1', type: 'text', x: 40, y: 16, w: 300, h: 24, locked: false, visible: true, props: { content: 'T' } },
  ], presetId };
}

describe('useReportCanvas — header/footer presets', () => {
  it('APPLY_HEADER_FOOTER_PRESET sets both zones with presetId and is undoable', () => {
    const { result } = renderHook(() => useReportCanvas());
    act(() => result.current.dispatch({
      type: 'APPLY_HEADER_FOOTER_PRESET',
      header: presetZone('band'),
      footer: { enabled: true, height: 30, elements: [], presetId: 'band' },
    }));
    expect(result.current.canvasState.header?.presetId).toBe('band');
    expect(result.current.canvasState.footer?.presetId).toBe('band');
    expect(result.current.canUndo).toBe(true);
    act(() => result.current.dispatch({ type: 'UNDO' }));
    expect(result.current.canvasState.header).toBeUndefined();
  });

  it('clears presetId when a header element is edited (manual customization)', () => {
    const { result } = renderHook(() => useReportCanvas());
    act(() => result.current.dispatch({
      type: 'APPLY_HEADER_FOOTER_PRESET',
      header: presetZone('band'),
      footer: { enabled: true, height: 30, elements: [], presetId: 'band' },
    }));
    act(() => result.current.dispatch({
      type: 'UPDATE_ELEMENT', pageId: '__header__', elementId: 'h1', patch: { props: { content: 'Edited' } },
    }));
    expect(result.current.canvasState.header?.presetId).toBeUndefined();
    expect(result.current.canvasState.header?.elements[0]?.props['content']).toBe('Edited');
  });

  it('CLEAR_HEADER_FOOTER empties both zones', () => {
    const { result } = renderHook(() => useReportCanvas());
    act(() => result.current.dispatch({
      type: 'APPLY_HEADER_FOOTER_PRESET',
      header: presetZone('band'),
      footer: { enabled: true, height: 30, elements: [], presetId: 'band' },
    }));
    act(() => result.current.dispatch({ type: 'CLEAR_HEADER_FOOTER' }));
    expect(result.current.canvasState.header?.enabled).toBe(false);
    expect(result.current.canvasState.header?.elements).toHaveLength(0);
    expect(result.current.canvasState.header?.presetId).toBeUndefined();
  });
});
