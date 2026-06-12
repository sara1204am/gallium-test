// Form Engine — live-preview adapter.
//
// Maps the authoring world (`FieldElement[]` = `LeafField | SectionSentinel`,
// with `key`, nested `validators`, `catalogCode`) to the renderer world
// (`FormField[]` with `name`, inline `options`) so the editor's working schema
// can be rendered by `Ga10FormsRenderer` live, with no server round-trip.
//
// CONVERGENCE: this now delegates to the SINGLE shared `lowerSchema` in
// `@ga10/shared` — the exact same translator the server publish pipeline uses.
// There is no longer a client-only `leafToFormField`. The editor preview and a
// real publish therefore lower identically. Choice options are resolved inline
// from catalogs the editor already has in memory (keyed by catalog code).

import {
  lowerSchema,
  type FieldElement,
  type FormField,
  type LowerSchemaOptions,
} from '@ga10/shared';
import type { CatalogOption } from './types';

/** Catalogs keyed by catalog code; each is the renderer's `CatalogOption[]`. */
export type PreviewCatalogs = Record<string, CatalogOption[]>;

/**
 * Convert the editor's working elements to renderer `FormField[]` for preview.
 * Accepts either raw `FieldElement[]` or the editor's `{ element }` row wrappers.
 * Section sentinels become display-only `section` heading fields.
 *
 * Thin wrapper over `@ga10/shared`'s `lowerSchema` so the client preview and the
 * server publish share one lowering implementation.
 */
export function toRenderFields(
  elements: ReadonlyArray<FieldElement | { element: FieldElement }>,
  catalogs: PreviewCatalogs = {},
): FormField[] {
  const opts: LowerSchemaOptions = { catalogs };
  return lowerSchema(elements, opts);
}

/** @deprecated Use `toRenderFields`. Kept for call sites that imported the old name. */
export const editorElementsToFormFields = toRenderFields;
