// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { CanvasElement } from '@ga10/shared';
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

  it('SELECT_ALL selects every element on the page (no history)', () => {
    const { result } = renderHook(() => useReportCanvas());
    const pageId = result.current.canvasState.pages[0]!.id;
    act(() => result.current.dispatch({ type: 'ADD_ELEMENT', pageId, element: el('a') }));
    act(() => result.current.dispatch({ type: 'ADD_ELEMENT', pageId, element: el('b') }));
    act(() => result.current.dispatch({ type: 'SELECT_ALL', pageId }));
    expect([...result.current.canvasState.selectedElementIds].sort()).toEqual(['a', 'b']);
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
