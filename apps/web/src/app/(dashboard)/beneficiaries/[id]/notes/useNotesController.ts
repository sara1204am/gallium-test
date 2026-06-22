'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useToast } from '@/context/ToastContext';
import {
  type BeneficiaryNote,
  type NoteColor,
  bulkPositionNotes,
  createNote,
  deleteNote,
  listNotes,
  updateNote,
} from '@/lib/api/beneficiary-detail';

/**
 * Walks up from a known element to the nearest scrollable ancestor. The notes
 * live inside `.bene-detail`, but the actual scroll container is the AppShell's
 * `<main>` — so positioning math must target whatever ancestor really scrolls.
 */
function findScrollContainer(start: Element | null): Element | null {
  let el = start?.parentElement ?? null;
  while (el) {
    const oy = getComputedStyle(el).overflowY;
    if (oy === 'auto' || oy === 'scroll') return el;
    el = el.parentElement;
  }
  return null;
}

// Single source of truth for one beneficiary's notes. Owns load, optimistic
// mutations, debounced position/size persistence (N5/N6), bring-to-front (N8)
// and the overlay open / placement / flash UI state.
export interface NotesController {
  notes: BeneficiaryNote[];
  loading: boolean;
  open: boolean;
  setOpen: React.Dispatch<React.SetStateAction<boolean>>;
  placing: boolean;
  setPlacing: React.Dispatch<React.SetStateAction<boolean>>;
  flashId: string | null;
  flash: (id: string) => void;
  addAt: (x: number, y: number, body?: string, color?: NoteColor) => Promise<string | null>;
  update: (note: BeneficiaryNote, persist?: boolean) => void;
  patch: (id: string, payload: Partial<Pick<BeneficiaryNote, 'body' | 'color' | 'x' | 'y' | 'w' | 'h'>>) => void;
  bringFront: (id: string) => void;
  remove: (id: string) => Promise<void>;
  locate: (id: string) => void;
}

const DEBOUNCE_MS = 500;

export function useNotesController(beneficiaryId: string, canWrite: boolean): NotesController {
  const toast = useToast();
  const t = useTranslations('beneficiaries.notes');
  const [notes, setNotes] = useState<BeneficiaryNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [flashId, setFlashId] = useState<string | null>(null);
  const timers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  useEffect(() => {
    let cancelled = false;
    listNotes(beneficiaryId)
      .then((rows) => { if (!cancelled) setNotes(rows); })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [beneficiaryId]);

  const flash = useCallback((id: string) => {
    setFlashId(id);
    setTimeout(() => setFlashId((c) => (c === id ? null : c)), 1700);
  }, []);

  const schedulePersist = useCallback(
    (id: string, payload: Partial<Pick<BeneficiaryNote, 'body' | 'color' | 'x' | 'y' | 'w' | 'h'>>) => {
      if (!canWrite) return;
      const existing = timers.current.get(id);
      if (existing) clearTimeout(existing);
      const timer = setTimeout(() => {
        timers.current.delete(id);
        updateNote(beneficiaryId, id, payload).catch(() => toast.error(t('saveFailed')));
      }, DEBOUNCE_MS);
      timers.current.set(id, timer);
    },
    [beneficiaryId, canWrite, toast, t],
  );

  // Local state update; `persist` debounces a PATCH (drag/resize/inline edit).
  const update = useCallback(
    (note: BeneficiaryNote, persist = false) => {
      setNotes((p) => p.map((n) => (n.id === note.id ? note : n)));
      if (persist) schedulePersist(note.id, { body: note.body, color: note.color, x: note.x, y: note.y, w: note.w, h: note.h });
    },
    [schedulePersist],
  );

  // Immediate local patch + debounced persist of just the changed fields.
  const patch = useCallback(
    (id: string, payload: Partial<Pick<BeneficiaryNote, 'body' | 'color' | 'x' | 'y' | 'w' | 'h'>>) => {
      setNotes((p) => p.map((n) => (n.id === id ? { ...n, ...payload } : n)));
      schedulePersist(id, payload);
    },
    [schedulePersist],
  );

  const addAt = useCallback(
    async (x: number, y: number, body = '', color: NoteColor = 'yellow'): Promise<string | null> => {
      if (!canWrite) return null;
      try {
        const created = await createNote(beneficiaryId, { x, y, body, color });
        setNotes((p) => [...p, created]);
        return created.id;
      } catch {
        toast.error(t('saveFailed'));
        return null;
      }
    },
    [beneficiaryId, canWrite, toast, t],
  );

  const bringFront = useCallback(
    (id: string) => {
      setNotes((p) => {
        const mz = p.reduce((m, n) => Math.max(m, n.zIndex), 0);
        return p.map((n) => (n.id === id ? { ...n, zIndex: mz + 1 } : n));
      });
      if (canWrite) updateNote(beneficiaryId, id, { zIndex: 1 }).catch(() => toast.error(t('saveFailed')));
    },
    [beneficiaryId, canWrite, toast, t],
  );

  const remove = useCallback(
    async (id: string) => {
      setNotes((p) => p.filter((n) => n.id !== id));
      try { await deleteNote(beneficiaryId, id); } catch { toast.error(t('saveFailed')); }
    },
    [beneficiaryId, toast, t],
  );

  const locate = useCallback((id: string) => {
    setOpen(true);
    flash(id);
    setTimeout(() => {
      const el = document.querySelector(`.bene-sticky[data-note-id="${id}"]`);
      const scroller = findScrollContainer(document.querySelector('.bene-detail'));
      if (el && scroller) {
        const top =
          el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - 90;
        scroller.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
      } else if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 70);
  }, [flash]);

  // Flush any pending debounced writes on unmount.
  useEffect(() => {
    const map = timers.current;
    return () => { for (const tm of map.values()) clearTimeout(tm); };
  }, []);

  // Persist coalesced positions when the overlay closes (N9 best-effort).
  const prevOpen = useRef(open);
  useEffect(() => {
    if (prevOpen.current && !open && canWrite && notes.length > 0) {
      bulkPositionNotes(beneficiaryId, notes.map((n) => ({ id: n.id, x: n.x, y: n.y, w: n.w, h: n.h }))).catch(() => toast.error(t('saveFailed')));
    }
    prevOpen.current = open;
  }, [open, beneficiaryId, canWrite, notes, toast, t]);

  return { notes, loading, open, setOpen, placing, setPlacing, flashId, flash, addAt, update, patch, bringFront, remove, locate };
}
