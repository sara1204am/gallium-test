'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { saveFormDraft, loadFormDraft, clearFormDraft } from '@/lib/db/offline-db';

interface UseFormAutosaveOptions {
  /** Unique key for this draft (e.g. "form-beneficiary-new" or "form-intake-<id>"). */
  formKey: string;
  /** Current form values to persist. */
  values: Record<string, unknown>;
  /** Autosave interval in ms. Default: 30 000 */
  intervalMs?: number;
}

interface UseFormAutosaveReturn {
  /** True when a restored draft is available and pending user decision. */
  hasDraft: boolean;
  /** Load the saved draft values so the caller can reset the form. */
  restoreDraft: () => Promise<Record<string, unknown> | null>;
  /** Delete the stored draft (call on successful submit). */
  clearDraft: () => Promise<void>;
  /** Dismiss the restore prompt without restoring. */
  dismissDraft: () => void;
}

export function useFormAutosave({
  formKey,
  values,
  intervalMs = 30_000,
}: UseFormAutosaveOptions): UseFormAutosaveReturn {
  const [hasDraft, setHasDraft] = useState(false);
  const valuesRef = useRef(values);

  useEffect(() => {
    valuesRef.current = values;
  });

  // Check for existing draft on mount.
  useEffect(() => {
    let cancelled = false;
    void loadFormDraft(formKey).then((draft) => {
      if (!cancelled && draft) setHasDraft(true);
    });
    return () => { cancelled = true; };
  }, [formKey]);

  // Periodic autosave.
  useEffect(() => {
    const id = setInterval(() => {
      void saveFormDraft(formKey, valuesRef.current);
    }, intervalMs);
    return () => clearInterval(id);
  }, [formKey, intervalMs]);

  const restoreDraft = useCallback(async () => {
    const draft = await loadFormDraft(formKey);
    setHasDraft(false);
    return draft;
  }, [formKey]);

  const clearDraft = useCallback(async () => {
    await clearFormDraft(formKey);
    setHasDraft(false);
  }, [formKey]);

  const dismissDraft = useCallback(() => {
    setHasDraft(false);
    void clearFormDraft(formKey);
  }, [formKey]);

  return { hasDraft, restoreDraft, clearDraft, dismissDraft };
}
