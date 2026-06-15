// lowerSchema — the SINGLE authoring→runtime translator.
//
// This is THE convergence fix. The editor live-preview (client) AND the publish
// pipeline (server) both call this one function, so an admin-authored form and a
// hand-written manual form lower to the identical runtime shape. It replaces the
// old client-only `leafToFormField` in
// apps/web/src/components/forms/preview-adapter.ts.
//
// Authoring world (`FieldElement` = `LeafField | SectionSentinel`, keyed by
// `key`, nested `validators`, `catalogCode`, i18n-key labels, XLSForm `relevant`)
//   → runtime world (`FormField`, keyed by `name`, top-level `required`, inline
//   `options[{value,label}]`, legacy `visibleIf`, structured `showOn`).
//
// Pure & deterministic — no I/O, no Date.now(), no randomness. Unit-tested.
// Imports nothing from the client (`src/lib`) or server (`src/server`) side.

import {
  isAuthoringContainer,
  isLeafField,
  type AuthoringContainer,
  type FieldElement,
  type FormElement,
  type LeafField,
} from '../types/form-engine';
import type { FieldType, FormField, FormFieldOption } from '../types/forms';
import type { FormNode } from './nodes';

/** Authoring field type → runtime renderer field type. All 14 authoring types map. */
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
  // Tier-2 types pulled forward from the zn45 roadmap (D-09) — authoring name
  // equals runtime name, so these lower through unchanged.
  map: 'map',
  slider: 'slider',
  autocomplete: 'autocomplete',
  'masked-text': 'masked-text',
  'select-input': 'select-input',
  'multiple-upload': 'multiple-upload',
  time: 'time',
  calculate: 'calculate',
  hidden: 'hidden',
};

/** A catalog option as supplied to the lowering (renderer/preview/package shapes overlap). */
export interface LoweringCatalogOption {
  value?: string;
  code?: string;
  uid?: string;
  label: string;
}

export interface LowerSchemaOptions {
  /** Resolved catalog options keyed by catalog `code`. */
  catalogs?: Record<string, LoweringCatalogOption[]>;
  /** Default language used to resolve i18n-keyed labels/help to literals. */
  defaultLocale?: string;
}

/** An editor row wrapper `{ element }` OR a raw `FormElement`. */
type LowerInput = FormElement | { element: FormElement };

function unwrap(entry: LowerInput): FormElement {
  return 'element' in entry ? (entry.element as FormElement) : entry;
}

/** Resolve the best literal label for a field (default-locale translation wins). */
function resolveLabel(field: LeafField, opts: LowerSchemaOptions): string {
  const loc = opts.defaultLocale;
  const t = loc ? field.translations?.[loc]?.label : undefined;
  return t || field.label || field.key;
}

function resolveHelp(field: LeafField, opts: LowerSchemaOptions): string | undefined {
  const loc = opts.defaultLocale;
  const t = loc ? field.translations?.[loc]?.helpText : undefined;
  return t || (field.settings?.helpText as string | undefined) || undefined;
}

function resolveOptions(
  field: LeafField,
  opts: LowerSchemaOptions,
): FormFieldOption[] | undefined {
  const catalogOptions = field.catalogCode ? opts.catalogs?.[field.catalogCode] : undefined;
  if (catalogOptions) {
    return catalogOptions.map((o) => ({
      value: o.value ?? o.code ?? o.uid ?? o.label,
      label: o.label,
    }));
  }
  if (field.options?.length) {
    return field.options
      .filter((o) => !o.deprecated)
      .map((o) => ({ value: o.value, label: o.label }));
  }
  return undefined;
}

/** Lower one authoring leaf field to a runtime `FormField`. */
export function lowerLeaf(field: LeafField, opts: LowerSchemaOptions = {}): FormField {
  const type = TYPE_MAP[field.type] ?? 'text';
  const options = resolveOptions(field, opts);
  const help = resolveHelp(field, opts);
  const placeholder = (field.settings?.placeholder as string | undefined) ?? undefined;

  const out: FormField = {
    name: field.key,
    type,
    label: resolveLabel(field, opts),
  };

  // Carry the stable identity so the publish rename-diff still works after the
  // stored shape is the lowered runtime shape (keyed by `name`, not `key`).
  if (field.uid) out.uid = field.uid;
  if (help) out.help = help;
  if (placeholder) out.placeholder = placeholder;
  if (field.validators?.required) out.required = true;
  if (field.default !== undefined && field.default !== null) out.defaultValue = field.default;
  if (options) out.options = options;
  if (field.catalogCode) {
    out.catalog = field.dependsOn?.field
      ? { catalog: field.catalogCode, dependsOn: [field.dependsOn.field] }
      : { catalog: field.catalogCode };
  }
  if (field.hidden) out.hidden = true;
  if (field.style) out.style = field.style;
  // Carry per-type UI config (Tier-2 renderers: slider/masked-text/map/...) from
  // the authoring `settings` sub-object into the runtime `ui` bag the renderers read.
  const uiKeys = [
    'min', 'max', 'step', 'range', 'mask', 'slotChar', 'lat', 'lng', 'zoom', 'geocode', 'maxFiles',
  ] as const;
  const ui: Record<string, unknown> = {};
  for (const k of uiKeys) {
    const v = field.settings?.[k];
    if (v !== undefined && v !== null && v !== '') ui[k] = v;
  }
  if (Object.keys(ui).length > 0) out.ui = { ...(out.ui as Record<string, unknown> | undefined), ...ui };
  // Carry the XLSForm skip-logic as the legacy `visibleIf` string so existing
  // renderer evaluation keeps working. Structured `showOn` lowering from XLSForm
  // expressions is deferred (see DECISIONS) — when authoring carries a structured
  // `showOn` directly it is passed through here.
  if (field.validators?.relevant) out.visibleIf = field.validators.relevant;
  const authoredShowOn = (field as { showOn?: FormField['showOn'] }).showOn;
  if (authoredShowOn) out.showOn = authoredShowOn;

  return out;
}

/** Lower an authoring layout container to its runtime container node (recursive). */
function lowerContainer(node: AuthoringContainer, opts: LowerSchemaOptions): FormNode {
  switch (node.type) {
    case 'row':
      return {
        type: 'row',
        fields: lowerSchema(node.fields, opts),
        ...(node.className ? { className: node.className } : {}),
      };
    case 'column':
      return {
        type: 'column',
        columns: node.columns.map((c) => ({
          fields: lowerSchema(c.fields, opts),
          ...(c.className ? { className: c.className } : {}),
        })),
        ...(node.className ? { className: node.className } : {}),
      };
    case 'accordion':
      return {
        type: 'accordion',
        items: node.items.map((i) => ({ header: i.header, fields: lowerSchema(i.fields, opts) })),
        ...(node.multiple ? { multiple: true } : {}),
      };
    case 'tabs':
      return {
        type: 'tabs',
        tabs: node.tabs.map((t) => ({ key: t.key, header: t.header, fields: lowerSchema(t.fields, opts) })),
      };
    case 'wizard':
      return {
        type: 'wizard',
        steps: node.steps.map((s) => ({ key: s.key, label: s.label, fields: lowerSchema(s.fields, opts) })),
        ...(node.validateOnNext ? { validateOnNext: true } : {}),
      };
  }
}

/**
 * Lower a whole authoring `schema[]` (leaves, section sentinels, and recursive
 * layout containers, optionally wrapped in editor `{ element }` rows) to the
 * runtime `FormNode[]`. Section sentinels become display-only `section` heading
 * fields; containers recurse into their child slots. Pure & deterministic.
 */
export function lowerSchema(
  elements: ReadonlyArray<LowerInput>,
  opts: LowerSchemaOptions = {},
): FormNode[] {
  const out: FormNode[] = [];
  let sectionIdx = 0;
  for (const entry of elements) {
    const el = unwrap(entry);
    if (isAuthoringContainer(el)) {
      out.push(lowerContainer(el, opts));
      continue;
    }
    if (!isLeafField(el)) {
      out.push({ name: `__section_${sectionIdx++}`, type: 'section', label: el.text });
      continue;
    }
    out.push(lowerLeaf(el, opts));
  }
  return out;
}
