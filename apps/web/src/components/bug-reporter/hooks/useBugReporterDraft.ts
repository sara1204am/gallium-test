'use client';

import { useEffect, useRef, useCallback } from 'react';
import { useBugReporterStore } from '@/store/bug-reporter.store';
import { confirmDialog } from 'primereact/confirmdialog';

const DRAFT_KEY = 'bug_reporter_draft';
const DRAFT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

interface Draft {
  title: string;
  description: string;
  steps: string;
  severity: string;
  savedAt: number;
}

export function useBugReporterDraft() {
  const formData = useBugReporterStore((s) => s.formData);
  const setFormData = useBugReporterStore((s) => s.setFormData);
  const panelOpen = useBugReporterStore((s) => s.panelOpen);
  const prefillData = useBugReporterStore((s) => s.prefillData);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const initialized = useRef(false);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      const draft: Draft = { ...formData, savedAt: Date.now() };
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
      } catch {
        // localStorage may be full or unavailable
      }
    }, 500);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [formData]);

  useEffect(() => {
    if (!panelOpen || initialized.current) return;
    initialized.current = true;

    if (prefillData) {
      setFormData(prefillData);
      return;
    }

    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const draft: Draft = JSON.parse(raw);
      if (Date.now() - draft.savedAt > DRAFT_MAX_AGE_MS) {
        localStorage.removeItem(DRAFT_KEY);
        return;
      }
      const dateStr = new Date(draft.savedAt).toLocaleString();
      confirmDialog({
        message: `Tienes un reporte sin terminar del ${dateStr}. ¿Deseas continuarlo?`,
        header: 'Reporte pendiente',
        acceptLabel: 'Continuar',
        rejectLabel: 'Empezar de nuevo',
        accept: () => setFormData(draft),
        reject: () => {
          setFormData({ title: '', description: '', steps: '', severity: '' });
          localStorage.removeItem(DRAFT_KEY);
        },
      });
    } catch {
      // corrupted draft
    }
  }, [panelOpen, prefillData, setFormData]);

  useEffect(() => {
    if (!panelOpen) initialized.current = false;
  }, [panelOpen]);

  const clearDraft = useCallback(() => {
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {
      // ignore
    }
  }, []);

  return { clearDraft };
}
