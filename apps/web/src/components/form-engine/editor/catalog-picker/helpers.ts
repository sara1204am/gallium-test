// Form Engine — CatalogPicker pure helpers.
//
// Extracted from the former `CatalogPicker.tsx` god file: catalog-code
// derivation, option-label resolution, system-row mapping and the
// `value|label` textarea parser used by the Create tab.

import type { FormEngineCatalog, FormEngineCatalogOption } from '@/lib/api/form-engine';
import type { CatalogItemRow as SystemCatalogItemRow } from '@/lib/api/catalog';

/** Stable catalog code we write to `field.catalogCode` for project catalogs. */
export function projectCatalogCode(c: FormEngineCatalog): string {
  return c.uid ?? c.id;
}

/** Resolve an option's display label honoring per-language objects. */
export function renderOptionLabel(
  option: { value: string; label: FormEngineCatalogOption['label'] },
  lang: string,
): string {
  const l = option.label;
  if (typeof l === 'string') return l || option.value;
  if (l && typeof l === 'object') {
    if (typeof l[lang] === 'string' && l[lang]) return l[lang];
    const first = Object.values(l).find((v) => typeof v === 'string' && v);
    if (typeof first === 'string') return first;
  }
  return option.value;
}

/** Map system `catalog_item` rows to the preview-friendly option shape. */
export function systemItemsToOptions(
  items: SystemCatalogItemRow[],
): FormEngineCatalogOption[] {
  return items
    .filter((it) => !it.softDelete)
    .map((it) => {
      const labelMap = it.labelTranslations;
      const label: FormEngineCatalogOption['label'] =
        labelMap && typeof labelMap === 'object' && Object.keys(labelMap).length
          ? (labelMap as Record<string, string>)
          : it.label ?? it.code;
      return { value: it.code, label };
    });
}

/**
 * Parse a `value|label` list. Each non-empty line is one option; a label of
 * `"label-only"` becomes both value (slugged) and label. The label is stored
 * as a per-language map keyed by `defaultLanguage` so it round-trips with the
 * rest of the editor.
 */
export function parseOptionsText(
  text: string,
  defaultLang: string,
): FormEngineCatalogOption[] {
  const out: FormEngineCatalogOption[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const [rawValue, ...rest] = line.split('|');
    const labelText = rest.join('|').trim();
    const value = (rawValue ?? '').trim();
    if (!value) continue;
    const label = labelText || value;
    out.push({ value, label: { [defaultLang]: label } });
  }
  return out;
}
