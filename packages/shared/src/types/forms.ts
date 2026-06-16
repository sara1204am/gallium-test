// Runtime form schema used by the Ga10Forms renderer + server submit path.
//
// This is the RUNTIME view of a form — the shape stored in
// `form_definition.fields` and served to the renderer. It is intentionally
// distinct from the authoring `FieldElement`/`LeafField` contract in
// `./form-engine.ts`: authoring is XLSForm-flavoured (key/validators/section
// sentinels), runtime is renderer-flavoured (name/required/options[{value,
// label}]). The publish pipeline lowers `FieldElement[]` → `FormField[]`.
//
// The seed (`apps/web/prisma/seed.ts` SAMPLE_FORMS) writes exactly this shape:
//   { name, type, label?, required?, placeholder?, help?, options? }
//
// Zod mirrors live in `../schemas/forms.ts`; the response-schema BUILDER lives
// in `./forms-zod.ts`. Keep all three in lockstep.

import type { ShowOn } from '../forms/show-on';

/** Field types the runtime renderer + validator understand. */
export type FieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'email'
  | 'password'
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
  // New built-ins introduced by the Form Engine rebuild.
  | 'consent'
  | 'rating'
  | 'matrix'
  | 'group'
  // Tier-2 renderers pulled forward from the zn45 roadmap (D-09 → implemented).
  | 'map'
  | 'slider'
  | 'autocomplete'
  | 'masked-text'
  | 'select-input'
  | 'multiple-upload'
  | 'time'
  // Display-only / non-data runtime types (lowered from the authoring
  // `message` / `calculate` / `hidden` field types by the publish pipeline).
  // They carry no validated value — the response-schema builder falls through
  // to `z.unknown()` for them.
  | 'message'
  | 'calculate'
  | 'hidden'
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
  /**
   * Stable 8-char hex field identity, carried through from the authoring
   * `LeafField.uid` by `lowerSchema`. The renderer ignores it; the publish
   * rename-diff reads it to migrate response data on a key change.
   */
  uid?: string;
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
   * Conditional visibility — a formula.js-subset expression over other fields'
   * values. When it evaluates falsy the field is hidden (not unmounted) and
   * omitted from the submit payload.
   *
   * @deprecated Legacy string DSL. The canonical conditional model is the
   * structured `showOn` below; `lowerSchema` emits `showOn`. `visibleIf` is
   * retained so hand-written manual forms and existing tests keep working while
   * the renderer supports both. New code should use `showOn`.
   */
  visibleIf?: string;
  /**
   * Structured conditional visibility (zn45-aligned JSON, no `eval`). When the
   * condition evaluates falsy the field is hidden and omitted from submit.
   * Replaces `visibleIf`. See `../forms/show-on.ts`.
   */
  showOn?: ShowOn;
  /** Structured conditional `required` — field is required when this is truthy. */
  requiredIf?: ShowOn;
  /** Structured conditional `disabled` — field is disabled when this is truthy. */
  disabledIf?: ShowOn;
  /** Statically disabled (non-conditional). */
  disabled?: boolean;
  /** Statically hidden (kept in state, no chrome). */
  hidden?: boolean;
  /** Layout/utility class string applied to the field wrapper (zn45 `tailwindcss`). */
  className?: string;
  /**
   * Per-field label cosmetics — additive sub-object authored via the Style tab
   * in the Form Engine editor. The renderer (FieldRow) applies these to the
   * field's `<label>` element so a label can be bolded, uppercased, accent-
   * coloured, or prefixed with a small icon without touching the global theme.
   * Mirrors `LeafField.style` (form-engine.ts) — same value space.
   */
  style?: {
    labelWeight?: 'regular' | 'medium' | 'bold';
    labelCase?: 'normal' | 'upper' | 'small-caps';
    labelColor?:
      | 'default'
      | 'muted'
      | 'accent'
      | 'success'
      | 'warning'
      | 'danger';
    /** PrimeIcon name without the `pi-` prefix, shown before the label. */
    labelIcon?: string;
  };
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

/** A renderer-ready form definition (`form_definition` projected for the renderer). */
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
 * shape (code/title/fields) consumed by the renderer.
 *
 * The exact field names are `formId`, `version`, `schema` — do NOT rename.
 */
export interface SerializedFormDefinition {
  formId: string;
  version: number;
  schema: FormSchema;
}

/** A persisted form definition row (mirrors `form_definition`). */
export interface FormDefinition {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  version: number;
  /** The runtime field list stored in the `fields` JSON column. */
  fields: FormField[];
  status: string;
  createdAt: string;
  updatedAt: number;
}

/** Runtime publish snapshot (mirrors `form_definition_version`). */
export interface FormDefinitionVersion {
  id: string;
  formId: string;
  version: number;
  /** Renderer field list pinned at publish time. */
  schema: FormField[];
  /** Catalogs pinned at publish time, keyed by code. */
  catalogs: Record<string, unknown>;
  /** Table columns pinned at publish time. */
  columns: unknown[];
  publishedAt: string;
  publishedBy: string | null;
}

/** Lifecycle status of a stored response. */
export type FormResponseStatus = 'draft' | 'submitted';

/** A submitted (or draft) form response (mirrors `form_response`). */
export interface FormResponse {
  id: string;
  formDefinitionId: string;
  /** Null for anonymous standalone submissions. */
  userId: string | null;
  /** The captured values, keyed by field `name`. */
  values: Record<string, unknown>;
  submittedAt: string;
  ipAddress: string | null;
  /** Entity this response is linked to (REQ-23/REQ-26). */
  recordId: string | null;
  recordModel: string | null;
  /** Schema version pinned for this response. */
  schemaVersion: number | null;
  status: string;
}

/**
 * One GIN-indexable field value row (mirrors `form_field_value`). Populated on
 * submit — one row per (response, fieldKey). Hybrid encoding stores both the
 * stable `uid` and the human-readable `code`.
 */
export interface FormFieldValue {
  id: string;
  responseId: string;
  recordId: string | null;
  formId: string;
  fieldKey: string;
  uid: string | null;
  code: string | null;
  valueText: string | null;
  createdAt: string;
}

/** A reusable form template (mirrors `form_template`). */
export interface FormTemplate {
  id: string;
  categoryId: string | null;
  name: string;
  slug: string;
  description: string | null;
  /** Authoring field list (`FieldElement[]` JSON) seeded into new forms. */
  fields: unknown[];
  catalogs: Record<string, unknown>;
  columns: unknown[];
  createdBy: string | null;
  createdAt: string;
  updatedAt: number;
}

/** A template category (mirrors `form_template_category`). */
export interface FormTemplateCategory {
  id: string;
  name: string;
  slug: string;
  sortOrder: number;
  createdAt: string;
}

/** A flattened catalog item for the renderer's option lists. */
export interface CatalogItem {
  id: string;
  key: string;
  label: string;
  parentKey?: string;
  metadata?: Record<string, unknown>;
}
