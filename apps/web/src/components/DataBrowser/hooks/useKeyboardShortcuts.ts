'use client';

import { useEffect, useRef } from 'react';

interface KeyboardShortcutHandlers {
  /** ⌘K / Ctrl+K — toggle the AI panel. */
  onToggleAi: () => void;
  /** Escape — close any open overlay/menu. */
  onCloseOverlays: () => void;
  /** ⌘C / Ctrl+C with a non-empty selection (and focus outside a text field). */
  onCopySelected: () => void;
  /** Whether there is a current row selection (gates ⌘C). */
  hasSelection: boolean;
}

const EDITABLE_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

function focusInEditable(): boolean {
  const el = document.activeElement as HTMLElement | null;
  if (!el) return false;
  return EDITABLE_TAGS.has(el.tagName) || el.isContentEditable;
}

/**
 * Global DataBrowser shortcuts: ⌘K (AI), Escape (close overlays), ⌘C (copy
 * selected rows as TSV). Subscribes once; the latest handlers are read from a
 * ref so the listener never needs to re-attach.
 */
export function useKeyboardShortcuts(handlers: KeyboardShortcutHandlers): void {
  const ref = useRef(handlers);
  ref.current = handlers;

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const h = ref.current;
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        h.onToggleAi();
        return;
      }
      if (e.key === 'Escape') {
        h.onCloseOverlays();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key === 'c' && h.hasSelection && !focusInEditable()) {
        e.preventDefault();
        h.onCopySelected();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
