'use client';

import { create } from 'zustand';

const FABS_KEY = 'ga10-assistant-fabs';

function initialFabs(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return localStorage.getItem(FABS_KEY) !== 'false';
  } catch {
    return true;
  }
}

/**
 * Global open/expanded/visibility state for the assistant widget. Shared so the
 * AppShell topbar toggle, the ⌘J shortcut, the FAB and the /ai deep-link all
 * drive the same panel. Conversation state lives in {@link useAssistant}.
 */
interface AssistantUIState {
  fabsVisible: boolean;
  open: boolean;
  expanded: boolean;
  closing: boolean;
  openPanel: (opts?: { expanded?: boolean }) => void;
  closePanel: () => void;
  toggleOpen: () => void;
  setExpanded: (v: boolean) => void;
  toggleExpanded: () => void;
  toggleFabs: () => void;
}

export const useAssistantStore = create<AssistantUIState>((set, get) => ({
  fabsVisible: initialFabs(),
  open: false,
  expanded: false,
  closing: false,
  openPanel: (opts) =>
    set((s) => ({ open: true, closing: false, expanded: opts?.expanded ?? s.expanded })),
  closePanel: () => {
    if (!get().open || get().closing) return;
    set({ closing: true });
    // Match the .ai-panel-out slide-out (200ms) before unmounting.
    setTimeout(() => set({ open: false, closing: false }), 200);
  },
  toggleOpen: () => {
    const s = get();
    if (s.open) s.closePanel();
    else s.openPanel();
  },
  setExpanded: (v) => set({ expanded: v }),
  toggleExpanded: () => set((s) => ({ expanded: !s.expanded })),
  toggleFabs: () =>
    set((s) => {
      const next = !s.fabsVisible;
      try {
        localStorage.setItem(FABS_KEY, String(next));
      } catch {
        /* storage unavailable */
      }
      // Hiding the launcher also closes an open panel (prototype behaviour).
      if (!next && s.open) return { fabsVisible: next, open: false, closing: false };
      return { fabsVisible: next };
    }),
}));
