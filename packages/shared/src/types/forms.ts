// Form schema used by Ga10Forms. Simplified vs. legacy `Ga10FormsFieldI`:
// - `dependsOn[]` replaces `parentKey` (supports N-level cascading).

export type FieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'email'
  | 'phone'
  | 'date'
  | 'datetime'
  | 'select'
  | 'multiselect'
  | 'radio'
  | 'checkbox'
  | 'switch'
  | 'file'
  | 'image'
  | 'signature'
  | 'address'
  | 'rich-text'
  | 'ai-suggest'
  // REQ-26 / REQ-35 / REQ-37 / REQ-6: new built-ins introduced by the
  // Form Engine rebuild.
  | 'consent'
  | 'rating'
  | 'matrix'
  | 'group'
  // Display-only section heading (renders as a heading; no value/validation).
  | 'section';

export interface CatalogRef {
  catalog: string;
  /** Field names this field depends on (for cascading). */
  dependsOn?: string[];
  /** Filter applied to catalog items (key/value match against dependsOn values). */
  filter?: Record<string, string>;
}

export interface FormFieldOption {
  value: string;
  label: string;
}

export interface FormField {
  name: string;
  type: FieldType;
  label?: string;
  help?: string;
  placeholder?: string;
  required?: boolean;
  defaultValue?: unknown;
  formCode?: string;
  /** Inline options for select/radio/multiselect — Tier 1 default. */
  options?: FormFieldOption[];
  /** For select-like fields backed by a catalog (Tier 2+). */
  catalog?: CatalogRef;
  /** Zod-style validators expressed in JSON. */
  validators?: { kind: string; args?: Record<string, unknown> }[];
  /** UI hints (col-span, conditional show, etc.). */
  ui?: Record<string, unknown>;
  /**
   * REQ-5: conditional visibility. A formula.js-subset expression over other
   * fields' values. When it evaluates falsy the field is hidden (not unmounted)
   * and omitted from the submit payload. Distinct from the block-based
   * `showWhen` (FieldBlocks) which is configured per-office; `visibleIf` lives
   * in the form schema itself.
   */
  visibleIf?: string;
}

/** Field types supported by the Tier 1 renderer + validator. */
export const TIER1_SUPPORTED_FIELD_TYPES = [
  'text',
  'textarea',
  'number',
  'email',
  'phone',
  'date',
  'datetime',
  'select',
  'multiselect',
  'radio',
  'checkbox',
  'switch',
  'file',
  'image',
  'signature',
] as const satisfies readonly FieldType[];

export type Tier1FieldType = (typeof TIER1_SUPPORTED_FIELD_TYPES)[number];

export interface FormSchema {
  code: string;
  title?: string;
  fields: FormField[];
}

/**
 * Wire-format representation of a published form definition, used by the
 * offline-caching layer (`GET /api/forms/definitions`) and the periodic-sync
 * engine. `formId` is the DB id of the `form_definition` row; `version` is the
 * monotonic integer version column on that row; `schema` is the renderer-ready
 * shape (code/title/fields) consumed by `Ga10FormsRenderer`.
 *
 * NOTE for Agent D / Agent F: the exact field names are `formId`, `version`,
 * `schema` — do NOT rename to `id` / `definitionId` / `payload` etc.
 */
export interface SerializedFormDefinition {
  formId: string;
  version: number;
  schema: FormSchema;
}

export interface CatalogItem {
  id: string;
  key: string;
  label: string;
  parentKey?: string;
  metadata?: Record<string, unknown>;
}
