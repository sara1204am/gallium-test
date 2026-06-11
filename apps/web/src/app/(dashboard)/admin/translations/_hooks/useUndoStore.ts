'use client';

import { create } from 'zustand';

/**
 * Undo-toast pattern for destructive ops. `scheduleDelete()` queues a row for
 * deletion after the toast countdown (5s). `cancel()` aborts the timer before
 * the actual DELETE fires. The component subscribed to this store renders the
 * progress-bar toast and triggers the API call when the timer expires.
 */
export interface PendingDelete {
  id: string;
  label: string;
  /** Function that performs the actual delete (called when the timer fires). */
  commit: () => Promise<void> | void;
  /** ms remaining before commit. */
  expiresAt: number;
  timer: ReturnType<typeof setTimeout> | null;
}

interface UndoStore {
  pending: PendingDelete | null;
  scheduleDelete: (input: { id: string; label: string; commit: () => Promise<void> | void; durationMs?: number }) => void;
  cancel: () => void;
  expire: () => void;
  /** Cancels any pending timer without firing commit. Safe to call on unmount. */
  cleanup: () => void;
}

export const useUndoStore = create<UndoStore>((set, get) => ({
  pending: null,
  scheduleDelete: ({ id, label, commit, durationMs = 5000 }) => {
    const existing = get().pending;
    if (existing?.timer) clearTimeout(existing.timer);
    const timer = setTimeout(() => {
      const cur = get().pending;
      if (!cur || cur.id !== id) return;
      void cur.commit();
      set({ pending: null });
    }, durationMs);
    set({
      pending: {
        id,
        label,
        commit,
        expiresAt: Date.now() + durationMs,
        timer,
      },
    });
  },
  cancel: () => {
    const cur = get().pending;
    if (cur?.timer) clearTimeout(cur.timer);
    set({ pending: null });
  },
  expire: () => {
    const cur = get().pending;
    if (!cur) return;
    if (cur.timer) clearTimeout(cur.timer);
    void cur.commit();
    set({ pending: null });
  },
  cleanup: () => {
    const cur = get().pending;
    if (cur?.timer) clearTimeout(cur.timer);
    set({ pending: null });
  },
}));
