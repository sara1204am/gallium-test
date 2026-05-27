'use client';

import { useEffect } from 'react';

export interface ShortcutHandlers {
  /** Cmd/Ctrl+K — open quick search */
  onQuickSearch?: () => void;
  /** Cmd/Ctrl+S — save active panel */
  onSave?: () => void;
  /** Esc — close active panel/dialog */
  onEscape?: () => void;
  /** Cmd/Ctrl+Enter — confirm active dialog */
  onConfirm?: () => void;
  /** Cmd/Ctrl+Shift+N — new key */
  onNewKey?: () => void;
}

/**
 * Translation Manager keyboard shortcuts. Bind on `document` so the panel and
 * dialogs both fire — they each register their own listener and short-circuit
 * via the handler signature.
 */
export function useKeyboardShortcuts(handlers: ShortcutHandlers): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const meta = e.metaKey || e.ctrlKey;
      if (meta && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        handlers.onQuickSearch?.();
        return;
      }
      if (meta && e.shiftKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        handlers.onNewKey?.();
        return;
      }
      if (meta && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handlers.onSave?.();
        return;
      }
      if (meta && e.key === 'Enter') {
        e.preventDefault();
        handlers.onConfirm?.();
        return;
      }
      if (e.key === 'Escape') {
        handlers.onEscape?.();
        return;
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [handlers]);
}
