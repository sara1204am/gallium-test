'use client';
import { useEffect } from 'react';
import type { CanvasState } from '@ga10/shared';
import type { CanvasAction } from './useReportCanvas';

interface UseReportKeyboardOptions {
  dispatch: React.Dispatch<CanvasAction>;
  canvasState: CanvasState;
  currentPageId: string | null;
  selectedIds: string[];
  onSave: () => void;
  onPreview: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitToPage: () => void;
  onShowShortcuts: () => void;
  onCommandPalette?: () => void;
}

function isEditingText(): boolean {
  const el = document.activeElement;
  if (!el) return false;
  const tag = el.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || (el as HTMLElement).isContentEditable;
}

export function useReportKeyboard({
  dispatch,
  canvasState,
  currentPageId,
  selectedIds,
  onSave,
  onPreview,
  onZoomIn,
  onZoomOut,
  onFitToPage,
  onShowShortcuts,
  onCommandPalette,
}: UseReportKeyboardOptions) {
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const ctrl = e.ctrlKey || e.metaKey;
      const shift = e.shiftKey;
      const pageId = currentPageId;

      // Command palette (#5) — open from anywhere, even inside an input.
      if (ctrl && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); onCommandPalette?.(); return; }

      // Always allow Ctrl+S / Ctrl+Z / Ctrl+Y regardless of focus
      if (ctrl && e.key === 's') { e.preventDefault(); onSave(); return; }
      if (ctrl && e.key === 'z') { e.preventDefault(); dispatch({ type: 'UNDO' }); return; }
      if (ctrl && (e.key === 'y' || (shift && e.key === 'z'))) { e.preventDefault(); dispatch({ type: 'REDO' }); return; }

      // Zoom — always active
      if (ctrl && (e.key === '=' || e.key === '+')) { e.preventDefault(); onZoomIn(); return; }
      if (ctrl && e.key === '-') { e.preventDefault(); onZoomOut(); return; }
      if (ctrl && e.key === '0') { e.preventDefault(); onFitToPage(); return; }
      if (ctrl && e.key === '1') { e.preventDefault(); /* 100% handled by caller */ return; }

      // Preview
      if (ctrl && e.key === 'p') { e.preventDefault(); onPreview(); return; }

      // Shortcuts modal
      if (e.key === '?' && !isEditingText()) { onShowShortcuts(); return; }

      // Rest only when canvas has focus (not in a form input)
      if (isEditingText()) return;
      if (!pageId) return;

      // Select all
      if (ctrl && e.key === 'a') {
        e.preventDefault();
        const page = canvasState.pages.find((p) => p.id === pageId);
        dispatch({ type: 'SET_SELECTION', elementIds: page?.elements.map((el) => el.id) ?? [] });
        return;
      }

      // Copy / Cut
      if (ctrl && e.key === 'c') { e.preventDefault(); dispatch({ type: 'COPY_SELECTION' }); return; }
      if (ctrl && e.key === 'x') {
        e.preventDefault();
        dispatch({ type: 'COPY_SELECTION' });
        if (selectedIds.length) dispatch({ type: 'DELETE_ELEMENT', pageId, elementIds: selectedIds });
        return;
      }

      // Paste
      if (ctrl && e.key === 'v') { e.preventDefault(); dispatch({ type: 'PASTE_ELEMENTS', pageId }); return; }

      // Duplicate
      if (ctrl && e.key === 'd') {
        e.preventDefault();
        if (selectedIds[0]) dispatch({ type: 'DUPLICATE_ELEMENT', pageId, elementId: selectedIds[0] });
        return;
      }

      // Group / Ungroup
      if (ctrl && !shift && e.key === 'g') {
        e.preventDefault();
        if (selectedIds.length >= 2) dispatch({ type: 'GROUP_ELEMENTS', pageId, elementIds: selectedIds });
        return;
      }
      if (ctrl && shift && e.key === 'G') {
        e.preventDefault();
        if (selectedIds[0]) dispatch({ type: 'UNGROUP_ELEMENTS', pageId, groupId: selectedIds[0] });
        return;
      }

      // Lock / Unlock toggle
      if (ctrl && e.key === 'l') {
        e.preventDefault();
        for (const id of selectedIds) {
          const page = canvasState.pages.find((p) => p.id === pageId);
          const el = page?.elements.find((el) => el.id === id);
          if (el) dispatch({ type: el.locked ? 'UNLOCK_ELEMENT' : 'LOCK_ELEMENT', pageId, elementId: id });
        }
        return;
      }

      // Delete / Backspace
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIds.length) {
        e.preventDefault();
        dispatch({ type: 'DELETE_ELEMENT', pageId, elementIds: selectedIds });
        return;
      }

      // Escape — deselect
      if (e.key === 'Escape') {
        dispatch({ type: 'SET_SELECTION', elementIds: [] });
        return;
      }

      // Arrow nudge
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) && selectedIds.length) {
        e.preventDefault();
        const step = shift ? 10 : 1;
        for (const id of selectedIds) {
          const page = canvasState.pages.find((p) => p.id === pageId);
          const el = page?.elements.find((el) => el.id === id);
          if (!el || el.locked) continue;
          const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
          const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
          dispatch({ type: 'MOVE_ELEMENT', pageId, elementId: id, x: el.x + dx, y: el.y + dy });
        }
        return;
      }

      // Z-order shortcuts
      if (ctrl && shift && e.key === ']') {
        e.preventDefault();
        if (selectedIds[0]) dispatch({ type: 'CHANGE_Z_ORDER', pageId, elementId: selectedIds[0], direction: 'bring-to-front' });
        return;
      }
      if (ctrl && e.key === ']') {
        e.preventDefault();
        if (selectedIds[0]) dispatch({ type: 'CHANGE_Z_ORDER', pageId, elementId: selectedIds[0], direction: 'bring-forward' });
        return;
      }
      if (ctrl && e.key === '[') {
        e.preventDefault();
        if (selectedIds[0]) dispatch({ type: 'CHANGE_Z_ORDER', pageId, elementId: selectedIds[0], direction: 'send-backward' });
        return;
      }
      if (ctrl && shift && e.key === '[') {
        e.preventDefault();
        if (selectedIds[0]) dispatch({ type: 'CHANGE_Z_ORDER', pageId, elementId: selectedIds[0], direction: 'send-to-back' });
        return;
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dispatch, canvasState, currentPageId, selectedIds, onSave, onPreview, onZoomIn, onZoomOut, onFitToPage, onShowShortcuts, onCommandPalette]);
}
