'use client';

/**
 * App-level AI configuration check for the Translation Manager.
 *
 * Reads `GET /api/translations/ai/config` once and caches the result for the
 * lifetime of the tab. Lets AI affordances (the AI Checks menu, EditPanel
 * "Generate with AI" buttons) disable themselves up front instead of
 * round-tripping into a 503 `ai_not_configured` (spec §5.2 / §3.3 #6).
 *
 * Returns `null` while loading, then `true`/`false`. Consumers can treat
 * `null` as "optimistically enabled" (the server still enforces the 503 gate).
 */
import { useEffect } from 'react';
import { create } from 'zustand';
import { aiGetConfig } from '@/lib/api/translations';

interface AiConfiguredState {
  configured: boolean | null;
  loading: boolean;
  load: () => Promise<void>;
}

const useStore = create<AiConfiguredState>((set, get) => ({
  configured: null,
  loading: false,
  load: async () => {
    const cur = get();
    if (cur.configured !== null || cur.loading) return;
    set({ loading: true });
    try {
      const res = await aiGetConfig();
      set({ configured: res.configured, loading: false });
    } catch {
      // On failure, leave `configured` null (optimistically enabled); the
      // server-side 503 guard remains the real enforcement point.
      set({ loading: false });
    }
  },
}));

/** Returns whether AI is configured (`null` while the first fetch resolves). */
export function useAiConfigured(): boolean | null {
  const configured = useStore((s) => s.configured);
  const load = useStore((s) => s.load);
  useEffect(() => {
    void load();
  }, [load]);
  return configured;
}
