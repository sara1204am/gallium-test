'use client';

import { useCallback, useState } from 'react';
import { type SuggestInput, type Suggestion, suggest } from '@/lib/api/ai';
import { suggestionCache } from '@/lib/db/suggestion-cache';

const MIN_LOCAL_RESULTS = 3;

interface UseAIAutoSuggestReturn {
  loading: boolean;
  error: string | null;
  fetchSuggestions: (input: SuggestInput) => Promise<Suggestion[]>;
  recordSelection: (fieldKey: string, value: string, context: Record<string, unknown>) => Promise<void>;
}

/**
 * Strategy (per ai-service.md):
 * 1. Query Dexie field_frequency for this field+context
 * 2. If ≥3 local results → return them (no network call)
 * 3. Else → call /api/ai/suggest, merge with local results
 * 4. On user selection → write to Dexie (learning loop)
 */
export function useAIAutoSuggest(): UseAIAutoSuggestReturn {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchSuggestions = useCallback(async (input: SuggestInput): Promise<Suggestion[]> => {
    setLoading(true);
    setError(null);
    try {
      const local = await suggestionCache.getSuggestions(
        input.fieldKey,
        (input.context as Record<string, unknown>) ?? {},
      );
      if (local.length >= MIN_LOCAL_RESULTS) {
        return local;
      }
      // Merge: remote results fill gaps, deduplicated by value
      const remote = await suggest(input);
      const seen = new Set(local.map((s) => s.value));
      const merged = [
        ...local,
        ...remote.suggestions.filter((s) => !seen.has(s.value)),
      ];
      return merged.slice(0, 5);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Unknown error';
      setError(msg);
      // Return whatever is cached, even if stale, so the UI stays useful offline
      try {
        return await suggestionCache.getSuggestions(
          input.fieldKey,
          (input.context as Record<string, unknown>) ?? {},
        );
      } catch {
        return [];
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const recordSelection = useCallback(async (
    fieldKey: string,
    value: string,
    context: Record<string, unknown>,
  ): Promise<void> => {
    try {
      await suggestionCache.recordSelection(fieldKey, value, context);
    } catch {
      // IndexedDB writes are best-effort; never block UI on a cache write failure
    }
  }, []);

  return { loading, error, fetchSuggestions, recordSelection };
}
