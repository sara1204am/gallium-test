import type { Locale } from '@/hooks/useCatalogTranslation';
import type { CatalogRow, CatalogItemRow } from '@/lib/api/catalog';

export type { CatalogRow, CatalogItemRow };

/** Catalog tree node built client-side from the flat catalog list. */
export interface CatalogTreeNodeVM {
  catalog: CatalogRow;
  itemCount: number;
  children: CatalogTreeNodeVM[];
}

export interface ViewSettings {
  density: 'compact' | 'normal';
  showIds: boolean;
  pinFirstCol: boolean;
  pinLastCol: boolean;
  visibleLanguages: Locale[];
}

export const DEFAULT_VIEW_SETTINGS: ViewSettings = {
  density: 'normal',
  showIds: false,
  pinFirstCol: false,
  pinLastCol: true,
  // All supported languages selected by default.
  visibleLanguages: ['es', 'en', 'fr', 'pt', 'de', 'it', 'ar'],
};

export const VIEW_SETTINGS_LS_KEY = 'catalog-workbench:view-settings:v2';
