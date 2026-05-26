// Form Engine — live-preview adapter.
//
// Maps the authoring world (`FieldElement[]` = `LeafField | SectionSentinel`,
// with `key`, nested `validators`, `catalogCode`) to the renderer world
// (`FormField[]` with `name`, inline `options`) so the editor's working schema
// can be rendered by `Ga10FormsRenderer` live, with no server round-trip.
//
// The publish pipeline performs the same lowering server-side; this is the
// client mirror used only by the editor's live-preview drawer. Choice options
// are resolved inline from catalogs the editor already has in memory (keyed by
// catalog code), so the renderer needs no separate catalog payload for preview.

import {
  isLeafField,
  type FieldElement,
  type FieldType,
  type FormField,
  type FormFieldOption,
  type LeafField,
} from '@ga10/shared';
import type { CatalogOption } from './types';

/** Authoring field type → renderer field type. All 14 authoring types map. */
const TYPE_MAP: Record<string, FieldType> = {
  text: 'text',
  textarea: 'textarea',
  number: 'number',
  select: 'select',
  multiselect: 'multiselect',
  radio: 'radio',
  checkbox: 'checkbox',
  datetime: 'datetime',
  rating: 'rating',
  upload: 'file',
  editor: 'rich-text',
  message: 'message',
  calculate: 'calculate',
  hidden: 'hidden',
};

/** Catalogs keyed by catalog code; each is the renderer's `CatalogOption[]`. */
export type PreviewCatalogs = Record<string, CatalogOption[]>;

function leafToFormField(field: LeafField, catalogs: PreviewCatalogs): FormField {
  const type = TYPE_MAP[field.type] ?? 'text';

  let options: FormFieldOption[] | undefined;
  const catalogOptions = field.catalogCode ? catalogs[field.catalogCode] : undefined;
  if (catalogOptions) {
    options = catalogOptions.map((o) => ({
      value: o.value ?? o.code ?? o.uid ?? o.label,
      label: o.label,
    }));
  } else if (field.options?.length) {
    options = field.options
      .filter((o) => !o.deprecated)
      .map((o) => ({ value: o.value, label: o.label }));
  }

  return {
    name: field.key,
    type,
    label: field.label || field.key,
    required: field.validators?.required,
    defaultValue: field.default ?? undefined,
    options,
    // `calculate` / `message` carry their body in label/help; pass the catalog
    // code through as a `ui` hint so view modes can resolve labels if needed.
    ...(field.catalogCode ? { catalog: { catalog: field.catalogCode } } : {}),
    // Pass per-field label cosmetics (Style tab) through to the renderer so
    // the PreviewDrawer mirrors what the published runtime will show.
    ...(field.style ? { style: field.style } : {}),
  };
}

/**
 * Convert the editor's working elements to renderer `FormField[]` for preview.
 * Accepts either raw `FieldElement[]` or the editor's `{ element }` row wrappers.
 * Section sentinels become display-only `section` heading fields.
 */
export function toRenderFields(
  elements: ReadonlyArray<FieldElement | { element: FieldElement }>,
  catalogs: PreviewCatalogs = {},
): FormField[] {
  const out: FormField[] = [];
  let sectionIdx = 0;
  for (const entry of elements) {
    const el = 'element' in entry ? entry.element : entry;
    if (!isLeafField(el)) {
      // Section sentinel → a display-only heading field.
      out.push({
        name: `__section_${sectionIdx++}`,
        type: 'section',
        label: el.text,
      });
      continue;
    }
    out.push(leafToFormField(el, catalogs));
  }
  return out;
}

/** @deprecated Use `toRenderFields`. Kept for call sites that imported the old name. */
export const editorElementsToFormFields = toRenderFields;
