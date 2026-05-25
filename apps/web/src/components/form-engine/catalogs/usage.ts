// Form Engine — Catalogs screen / usage classification (spec §7).
//
// The authoring catalog DTO carries no binding metadata, so the "Used as"
// dimension is derived client-side by scanning every workbench form's schema for
// fields bound to a catalog (`catalogCode`) and bucketing by the binding field
// type:
//   • single-choice (`select` / `radio`)  → Dropdown
//   • multi-choice  (`multiselect`)        → List
//   • both kinds present                   → Mixed
//   • no binding                           → Unused
//
// A field binds to a catalog by `catalogCode`, which matches the catalog's `name`
// (the package `code`). Pure + presentational-free so it is unit-testable.

import type { FieldElement, WorkbenchForm } from '@ga10/shared';
import { isLeafField } from '@ga10/shared';

/** The four usage buckets shown in the list badge + the "Used as" filter. */
export type CatalogUsage = 'dropdown' | 'list' | 'mixed' | 'unused';

const SINGLE_CHOICE = new Set(['select', 'radio']);
const MULTI_CHOICE = new Set(['multiselect']);

/**
 * Build a `catalogCode → CatalogUsage` map from the project's workbench forms.
 * Codes never referenced by any field are simply absent (callers treat a missing
 * key as `unused`).
 */
export function computeCatalogUsage(
  forms: WorkbenchForm[],
): Map<string, CatalogUsage> {
  // Per code: whether a single-choice and/or multi-choice binding was seen.
  const seen = new Map<string, { single: boolean; multi: boolean }>();

  const visit = (elements: FieldElement[]) => {
    for (const el of elements) {
      if (!isLeafField(el)) continue;
      const code = el.catalogCode;
      if (!code) continue;
      const entry = seen.get(code) ?? { single: false, multi: false };
      if (SINGLE_CHOICE.has(el.type)) entry.single = true;
      else if (MULTI_CHOICE.has(el.type)) entry.multi = true;
      else continue; // catalogCode on a non-choice field — ignore.
      seen.set(code, entry);
    }
  };

  for (const form of forms) {
    if (Array.isArray(form.schema)) visit(form.schema);
  }

  const usage = new Map<string, CatalogUsage>();
  for (const [code, { single, multi }] of seen) {
    if (single && multi) usage.set(code, 'mixed');
    else if (single) usage.set(code, 'dropdown');
    else if (multi) usage.set(code, 'list');
  }
  return usage;
}

/** Resolve a catalog's usage bucket, defaulting to `unused`. */
export function usageForCatalog(
  catalogName: string,
  usageMap: Map<string, CatalogUsage>,
): CatalogUsage {
  return usageMap.get(catalogName) ?? 'unused';
}
