// Form Engine — CatalogPicker shared types.
//
// Extracted from the former `CatalogPicker.tsx` god file. These are the value
// shapes the picker's tabs, groups, detail pane and preview all operate over.

import type { FormEngineCatalogOption } from '@/lib/api/form-engine';

export interface CatalogPick {
  /** Catalog `code` written to `field.catalogCode` (project: uid ?? id, system: code). */
  code: string;
  /** Catalog display name (used in the binding chip). */
  name: string;
}

export interface CatalogPickerProps {
  open: boolean;
  /** Restrict the project catalog list to a component, or null for the project scope. */
  componentId: string | null;
  /** Project default language — used for option-label resolution in the preview. */
  defaultLanguage: string;
  /** The currently bound catalog code (if any), to seed the selection. */
  currentCode?: string | null;
  /** The field type the picker was opened for, drives the render-as toggle. */
  fieldType: 'select' | 'multiselect' | 'radio';
  onPick: (pick: CatalogPick) => void;
  onClose: () => void;
}

export type PickerTab = 'library' | 'create';
export type RenderAs = 'select' | 'multiselect' | 'radio';
export type CatalogSource = 'project' | 'system';

/** Unified DTO the library tab + preview operate over. */
export interface UnifiedCatalog {
  /** Source-namespaced React key (`project:<id>` / `system:<id>`). */
  rowKey: string;
  /** Value written to `field.catalogCode` when the user picks this catalog. */
  code: string;
  /** Internal id (project FE catalog `id` or system `catalog.id`). */
  id: string;
  /** Display name. */
  name: string;
  /** Optional description. */
  description: string;
  /** Optional title override (project catalogs). */
  title: string | null;
  /** Total item count (used by the eyebrow count + card meta). */
  optionCount: number;
  /** Options for the preview, when already known (project catalogs). */
  options: FormEngineCatalogOption[] | null;
  /** Source bucket. */
  source: CatalogSource;
}

/** Local state shape for the live-preview demo controls. */
export interface PreviewDemoState {
  select?: string;
  multi?: string[];
  radio?: string;
}

export const EMPTY_PREVIEW: PreviewDemoState = {};
