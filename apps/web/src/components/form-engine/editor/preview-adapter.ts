// Form Engine — live-preview adapter.
//
// Maps the authoring world (`FieldElement[]` = LeafField | SectionSentinel,
// with `key`, nested `validators`, `catalogCode`) to the renderer world
// (`FormField[]` with `name`, inline `options`) so the editor's working schema
// can be rendered by `Ga10FormsRenderer` live, with no server round-trip.
//
// Choice options are resolved inline from the catalogs already loaded in the
// editor (`useCatalogs`), so the renderer needs no separate catalog payload.
// Section sentinels and non-input types (message/calculate/hidden) are skipped
// in this first pass — the preview shows the actual input fields in order.

import {
  isLeafField,
  type FieldElement,
  type FieldType,
  type FormEngineCatalog,
  type FormField,
  type FormFieldOption,
  type I18nMap,
  type LeafField,
} from '@ga10/shared';

/** Authoring field type → renderer field type. `null` ⇒ not previewable. */
const TYPE_MAP: Record<string, FieldType | null> = {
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
  editor: 'textarea',
  // Non-input / structural — omitted from the interactive preview:
  message: null,
  calculate: null,
  hidden: null,
  title: null,
};

/** Same code derivation the field-detail catalog picker uses. */
function catalogCode(catalog: FormEngineCatalog): string {
  return catalog.aliases[0] ?? catalog.uid ?? catalog.id;
}

/** Pick a display string from a label that may be an i18n map or a plain string. */
function pickLabel(label: I18nMap | string | undefined, locale: string): string {
  if (!label) return '';
  if (typeof label === 'string') return label;
  return label[locale] ?? Object.values(label)[0] ?? '';
}

function leafToFormField(
  field: LeafField,
  catalogs: FormEngineCatalog[],
  locale: string,
): FormField | null {
  const type = TYPE_MAP[field.type];
  if (!type) return null;

  let options: FormFieldOption[] | undefined;
  if (field.catalogCode) {
    const cat = catalogs.find((c) => catalogCode(c) === field.catalogCode);
    options = cat?.options.map((o) => ({ value: o.value, label: pickLabel(o.label, locale) }));
  } else if (field.options?.length) {
    options = field.options
      .filter((o) => !o.deprecated)
      .map((o) => ({ value: o.value, label: pickLabel(o.label, locale) }));
  }

  return {
    name: field.key,
    type,
    label: pickLabel(field.label, locale) || field.key,
    required: field.validators?.required,
    options,
  };
}

/**
 * Convert the editor's working elements to renderer `FormField[]` for preview.
 * Accepts either raw `FieldElement[]` or the editor's `{ element }` rows.
 */
export function editorElementsToFormFields(
  elements: ReadonlyArray<FieldElement | { element: FieldElement }>,
  catalogs: FormEngineCatalog[],
  locale = 'en',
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
        label: pickLabel(el.text, locale),
      });
      continue;
    }
    const mapped = leafToFormField(el, catalogs, locale);
    if (mapped) out.push(mapped);
  }
  return out;
}
