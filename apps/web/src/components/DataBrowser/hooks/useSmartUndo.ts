'use client';

import { create } from 'zustand';
import type { UndoEntry } from '../types';

const UNDO_TTL_MS = 5_000;

interface UndoStore {
  entries: UndoEntry[];
  push: (label: string, undo: () => void | Promise<void>) => string;
  dismiss: (id: string) => void;
  execute: (id: string) => void;
  sweep: () => void;
}

export const useSmartUndo = create<UndoStore>((set, get) => ({
  entries: [],

  push(label, undo) {
    const id = crypto.randomUUID();
    const entry: UndoEntry = { id, label, undo, expiresAt: Date.now() + UNDO_TTL_MS };
    set((s) => ({ entries: [...s.entries, entry] }));
    // Auto-dismiss after TTL
    setTimeout(() => get().dismiss(id), UNDO_TTL_MS);
    return id;
  },

  dismiss(id) {
    set((s) => ({ entries: s.entries.filter((e) => e.id !== id) }));
  },

  execute(id) {
    const entry = get().entries.find((e) => e.id === id);
    if (!entry) return;
    get().dismiss(id);
    void Promise.resolve(entry.undo());
  },

  sweep() {
    const now = Date.now();
    set((s) => ({ entries: s.entries.filter((e) => e.expiresAt > now) }));
  },
}));
