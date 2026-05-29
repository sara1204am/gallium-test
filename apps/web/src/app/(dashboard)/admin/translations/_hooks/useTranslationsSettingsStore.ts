'use client';

/**
 * Zustand store caching the module-wide `translation_module_settings` row.
 * The first consumer triggers the fetch; subsequent renders read from cache.
 * Used by PreviewIframeDialog to know whether the preview URL is configured.
 */
import { create } from 'zustand';
import { getSettings, type TranslationSettings } from '@/lib/api/translations';

interface SettingsState {
  settings: TranslationSettings | null;
  loading: boolean;
  loadedAt: number | null;
  load: () => Promise<TranslationSettings | null>;
  invalidate: () => void;
}

export const useTranslationsSettingsStore = create<SettingsState>((set, get) => ({
  settings: null,
  loading: false,
  loadedAt: null,
  load: async () => {
    const cur = get();
    if (cur.settings) return cur.settings;
    if (cur.loading) return cur.settings;
    set({ loading: true });
    try {
      const s = await getSettings();
      set({ settings: s, loading: false, loadedAt: Date.now() });
      return s;
    } catch {
      set({ loading: false });
      return null;
    }
  },
  invalidate: () => set({ settings: null, loadedAt: null }),
}));
