'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  bugReportFormSchema,
  type BugReportFormValues,
} from '../schemas/bug-report-form.schema';

const STORAGE_KEY = 'bug_reporter_draft';
const DRAFT_MAX_AGE_MS = 24 * 3600 * 1000;
const DEBOUNCE_MS = 500;

export interface StoredDraft {
  values: BugReportFormValues;
  savedAt: number;
}

function readDraft(): StoredDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredDraft;
    if (!parsed.savedAt || Date.now() - parsed.savedAt > DRAFT_MAX_AGE_MS) {
      window.localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    const validated = bugReportFormSchema.safeParse(parsed.values);
    if (!validated.success) return null;
    return { values: validated.data, savedAt: parsed.savedAt };
  } catch {
    return null;
  }
}

export function useBugReporterDraft() {
  const [draft, setDraft] = useState<StoredDraft | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setDraft(readDraft());
  }, []);

  const saveDraft = useCallback((values: BugReportFormValues) => {
    if (typeof window === 'undefined') return;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      const payload: StoredDraft = { values, savedAt: Date.now() };
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      } catch {
        // quota or disabled storage — ignore silently
      }
    }, DEBOUNCE_MS);
  }, []);

  const clearDraft = useCallback(() => {
    if (typeof window === 'undefined') return;
    if (timerRef.current) clearTimeout(timerRef.current);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch { /* ignore */ }
    setDraft(null);
  }, []);

  const reloadDraft = useCallback(() => {
    setDraft(readDraft());
  }, []);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  return { draft, saveDraft, clearDraft, reloadDraft };
}
