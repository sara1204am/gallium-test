// Form Engine — shared TypeScript types (Phase 2a rebuild).
//
// These are the authoring contracts every layer codes against: the React
// editor/workbench, the Route Handlers, the repositories, and the runtime
// publish pipeline all import from here. They are CLIENT-SAFE — this file
// imports nothing from Prisma or any server-only module. The DTOs below mirror
// the new `fe_*` Prisma models (see `apps/web/prisma/schema.prisma`) but carry
// only plain JSON-serialisable fields.
//
// Zod schemas mirroring every type here live in `../schemas/form-engine.ts` —
// keep the two files in lockstep.
//
// Identity rule: `uid` (8-char hex) is the stable identity key on forms,
// fields, catalogs, and catalog items — it survives renames. `id`, `formId`,
// `serviceKey`, and `code` are display slugs and may change.

// ─── i18n primitives ─────────────────────────────────────────────────────────

/** A literal string keyed by language code, e.g. `{ en: "Name", fr: "Nom" }`. */
export type I18nMap = Record<string, string>;

// ─── Field-level types (the `schema[]` array of a form) ──────────────────────

/** Renderer field types a Form Engine leaf field can carry (spec §6.6 — 14 core types). */
export type FormEngineFieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'select'
  | 'multiselect'
  | 'radio'
  | 'checkbox'
  | 'datetime'
  | 'message'
  | 'upload'
  | 'rating'
  | 'editor'
  // Tier-2 authoring types pulled forward from the zn45 roadmap (D-09).
  | 'map'
  | 'slider'
  | 'autocomplete'
  | 'masked-text'
  | 'select-input'
  | 'multiple-upload'
  | 'time'
  | 'calculate'
  | 'hidden';

/**
 * Field validators. `constraint`/`relevant` are XPath/XLSForm expressions
 * evaluated at form-fill time. Stored on a leaf field under `validators`
 * (the seed writes them this way — `{ validators: { required: true } }`).
 */
export interface FieldValidators {
  /** Hard-required flag. */
  required?: boolean;
  /** XPath/XLSForm expression; evaluated on blur. */
  constraint?: string;
  /** i18n literal text shown when `constraint` fails (NOT a translation key). */
  constraintMessage?: I18nMap;
  /** XPath/XLSForm skip-logic; field hidden + validators skipped when false. */
  relevant?: string;
}

/** Inline choice option carried on a leaf field that is not catalog-backed. */
export interface FieldOption {
  value: string;
  /** i18n translation key OR literal label, depending on context. */
  label: string;
  /** Stable 8-char hex option identity (optional on inline options). */
  uid?: string;
  /** Option retained for historical responses, suppressed from new captures. */
  deprecated?: boolean;
  /** ISO timestamp when this option was marked deprecated. */
  deprecatedAt?: string;
  /** Human-readable reason surfaced in view/print modes. */
  deprecatedReason?: string;
  /** Optional numeric score contributed by this option to the response total. */
  score?: number;
}

/** Per-locale overrides for a single field's user-facing strings. */
export interface FieldTranslations {
  [locale: string]: {
    label?: string;
    placeholder?: string;
    helpText?: string;
    validationMessages?: Record<string, string>;
  };
}

/**
 * A leaf field — one input in a form's flat `schema[]` array. The exact shape
 * matches the seed JSON (`apps/web/prisma/seed.ts`): `{ type, key, label,
 * validators?, catalogCode?, default?, showTime?, formats?, maxSize?, text?,
 * severity?, ... }`. `label`/`text` are i18n translation keys resolved against
 * the package i18n tree at publish time (or literals while authoring).
 */
export interface LeafField {
  type: FormEngineFieldType;
  /** Current field name. Display slug — NOT stable; use `uid` for identity. */
  key: string;
  /** Stable 8-char hex field identity; survives renames. */
  uid?: string;
  /** i18n translation key (or literal) for the field label. */
  label?: string;
  validators?: FieldValidators;
  /** XPath/XLSForm computed value; always present on `type: "calculate"`. */
  calculation?: string;
  /** Initial value (literal or expression) before the user touches the field. */
  default?: string | number | boolean | null;
  /** When true the input is suppressed from the UI but kept in form state. */
  hidden?: boolean;
  /** Catalog `code` for select/multiselect/radio backed by a shared catalog. */
  catalogCode?: string;
  /** Optional reference to a TableColumnDef.id this field writes to. */
  linkedColumnKey?: string;
  /** Inline choices (rare — catalogs are preferred). */
  options?: FieldOption[];
  /** Numeric step (number fields). */
  step?: number;
  /** Decimal precision (number fields). */
  maxFractionDigits?: number;
  /** True when the source was `datetime`; false ⇒ date-only (datetime fields). */
  showTime?: boolean;
  /** Upload size cap in bytes (upload fields). */
  maxSize?: number;
  /** Accepted MIME / extension list (upload fields). */
  formats?: string[];
  /** Display-only body text for `type: "message"` — an i18n key or literal. */
  text?: string;
  /** Severity for `type: "message"`. */
  severity?: 'info' | 'warn' | 'error' | 'success';
  /** Field retained for historical responses, suppressed from new captures. */
  deprecated?: boolean;
  /** ISO timestamp when this field was marked deprecated. */
  deprecatedAt?: string;
  /** Human-readable reason surfaced in view/print modes. */
  deprecatedReason?: string;
  /** Locale-keyed overrides for label / placeholder / help / validators. */
  translations?: FieldTranslations;
  /** Cascading select dependency — selecting `dependsOn.field` filters options. */
  dependsOn?: {
    field: string;
    via?: string;
  };
  /** Per-field PDF/print options. */
  pdf?: {
    /** Omit this field from PDF export and the browser print view. */
    hidden?: boolean;
  };
  /**
   * Extra per-type settings not promoted to top-level columns on `LeafField`.
   * Authored via the Settings tab in the Field Detail panel; the form schema is
   * `Json` in Prisma so this is additive — no migration needed. Keys map to the
   * prototype's `FIELD_TYPES[type].config[]` controls (placeholder, minLength,
   * maxLength, pattern, trim, transform, rows, mask, requireUpper, …).
   */
  settings?: Record<string, unknown>;
  /**
   * Per-field label cosmetics, authored via the Style tab in the Field Detail
   * panel. All sub-keys are optional; the publisher passes them through to the
   * renderer so a label can be bolded, uppercased, accent-coloured, or prefixed
   * with a small icon without touching the global theme.
   */
  style?: {
    labelWeight?: 'regular' | 'medium' | 'bold';
    labelCase?: 'normal' | 'upper' | 'small-caps';
    labelColor?: 'default' | 'muted' | 'accent' | 'success' | 'warning' | 'danger';
    /** Optional PrimeIcon name (`pi-*` without the prefix) shown before the label. */
    labelIcon?: string;
  };
}

/**
 * A section sentinel — an in-flow visual break marking the start of a group.
 * Sections are flat sentinels, not wrappers (no end markers). The seed writes
 * `{ type: 'title', text: <label>, style: 'section' }`.
 */
export interface SectionSentinel {
  type: 'title';
  /** i18n translation key (or literal) for the section header. */
  text: string;
  style: 'section';
}

/**
 * One entry in a form's `schema[]` — either a leaf field or a section
 * sentinel. Discriminate on `type` (`'title'` ⇒ section).
 */
export type FieldElement = LeafField | SectionSentinel;

// ─── Authoring container nodes (recursive nesting, R11) ──────────────────────
//
// The editor can nest fields under layout containers. These are the AUTHORING
// shape (children are `FormElement[]`); `lowerSchema` lowers them to the runtime
// container nodes in `../forms/nodes.ts`, recursing into children. They mirror
// the runtime containers so the editor and the renderer stay aligned.

export interface AuthoringRow {
  type: 'row';
  fields: FormElement[];
  className?: string;
}
export interface AuthoringColumn {
  type: 'column';
  columns: Array<{ fields: FormElement[]; className?: string }>;
  className?: string;
}
export interface AuthoringAccordion {
  type: 'accordion';
  items: Array<{ header: string; fields: FormElement[] }>;
  multiple?: boolean;
}
export interface AuthoringTabs {
  type: 'tabs';
  tabs: Array<{ key: string; header: string; fields: FormElement[] }>;
}
export interface AuthoringWizard {
  type: 'wizard';
  steps: Array<{ key: string; label: string; fields: FormElement[] }>;
  validateOnNext?: boolean;
}

/** A layout container authored in the editor; nests `FormElement[]`. */
export type AuthoringContainer =
  | AuthoringRow
  | AuthoringColumn
  | AuthoringAccordion
  | AuthoringTabs
  | AuthoringWizard;

const AUTHORING_CONTAINER_TYPES: ReadonlySet<string> = new Set([
  'row',
  'column',
  'accordion',
  'tabs',
  'wizard',
]);

/** Narrowing guard: is this element a layout container? */
export function isAuthoringContainer(el: FormElement): el is AuthoringContainer {
  return AUTHORING_CONTAINER_TYPES.has((el as { type: string }).type);
}

/**
 * One entry in the editor's working schema — a leaf field, a section sentinel,
 * or a (recursive) layout container. `FieldElement` stays the non-container
 * subset for back-compat with existing flat call sites.
 */
export type FormElement = FieldElement | AuthoringContainer;

/** Narrowing guard: is this element a section sentinel? Accepts any FormElement. */
export function isSectionSentinel(el: FormElement): el is SectionSentinel {
  return (el as { type: string }).type === 'title';
}

/** Narrowing guard: is this element a leaf field (not a section or container)? */
export function isLeafField(el: FormElement): el is LeafField {
  return (el as { type: string }).type !== 'title' && !isAuthoringContainer(el);
}

/**
 * Coerce a raw field object to the canonical `FieldElement` shape. The AI
 * analyze job (and some legacy data) emit `required` / `constraint` /
 * `constraintMessage` / `relevant` as TOP-LEVEL keys, but `LeafField` keeps
 * them under `validators`. The strict `fieldElementSchema` rejects the
 * top-level keys, so normalize on read (DTO) and before persist (analyze) to
 * keep the autosave path working and validation honored at runtime.
 */
export function normalizeFieldElement(raw: unknown): FieldElement {
  if (!raw || typeof raw !== 'object') return raw as FieldElement;
  const f = { ...(raw as Record<string, unknown>) };
  if (f.type === 'title') return f as unknown as SectionSentinel;

  const existing = (f.validators as FieldValidators | undefined) ?? {};
  const validators: FieldValidators = { ...existing };
  if (typeof f.required === 'boolean') {
    validators.required = f.required as boolean;
    delete f.required;
  }
  if (typeof f.constraint === 'string') {
    validators.constraint = f.constraint as string;
    delete f.constraint;
  }
  if (f.constraintMessage && typeof f.constraintMessage === 'object') {
    validators.constraintMessage = f.constraintMessage as I18nMap;
    delete f.constraintMessage;
  }
  if (typeof f.relevant === 'string') {
    validators.relevant = f.relevant as string;
    delete f.relevant;
  }
  if (Object.keys(validators).length > 0) f.validators = validators;
  return f as unknown as LeafField;
}

/** Normalize an array of raw field elements (see `normalizeFieldElement`). */
export function normalizeFieldElements(raw: unknown): FieldElement[] {
  return Array.isArray(raw) ? raw.map(normalizeFieldElement) : [];
}

// ─── Table columns & choice lists (workbench-form JSON sub-shapes) ───────────

/** Logical data type of a workbench-form-managed column. */
export type ColumnType = 'text' | 'number' | 'date' | 'boolean' | 'select';

/**
 * A user-defined table column in the form builder. Columns are stored in the
 * `fe_workbench_form.columns` JSON array and bound to fields via
 * `LeafField.linkedColumnKey`. Shape: `{ id, name, type, linkedFieldKeys }`.
 */
export interface ColumnDef {
  id: string;
  /** Display name; must be non-empty, unique within the form, not reserved. */
  name: string;
  type: ColumnType;
  /** Keys of `LeafField`s currently bound to this column (denormalised). */
  linkedFieldKeys: string[];
}

/**
 * Back-compat alias for `ColumnDef` — the master contract called this
 * `TableColumnDef`. Both names refer to the same shape.
 */
export type TableColumnDef = ColumnDef;

/** Per-choice-list metadata stored alongside a workbench form. */
export interface ChoiceListMetaEntry {
  /** Stable 8-char hex; links the inline list to a promoted catalog. */
  uid?: string;
  /** True when this list was backfilled from a catalog. */
  backfilled?: boolean;
  type?: string;
  /** Catalog id once the inline list has been promoted to a catalog. */
  catalogId?: string;
}

/** A single inline choice list (`fe_workbench_form.choiceLists[name]`). */
export type ChoiceList = FieldOption[];

// ─── Workbench form (the central authoring entity) ───────────────────────────

/** Authoring lifecycle status of a workbench form. */
export type WorkbenchFormStatus =
  | 'uploaded'
  | 'analyzing'
  | 'analyzed'
  | 'ready'
  | 'approved';

/** Form role: a normal data-collection form or the per-component master. */
export type FormEngineFormRole = 'data-collection' | 'common-fields';

/** Per-form PDF/print configuration (`fe_workbench_form.pdfSettings`). */
export interface FormPdfSettings {
  logoPath?: string;
  headerTitle?: string;
  footerNote?: string;
  pageSize?: string;
  orientation?: 'portrait' | 'landscape';
}

/**
 * A form under authoring. Mirrors the `fe_workbench_form` Prisma model. JSONB-
 * heavy by design. Source documents live in MinIO — only file metadata
 * (`fileName`/`fileSize`/`fileType`) + the object key (`fileKey`) are
 * persisted; no BYTEA blob.
 *
 * NOTE (Phase 2a alignment): the model column is `schema` (the
 * `FieldElement[]`). There is no separate raw-AI `schema` column on the new
 * model — `schema` IS the field list. `fieldCount`, `pdfSettings`, and
 * `softDelete` are new on the model vs the master contract.
 */
export interface WorkbenchForm {
  id: string;
  projectId: string;
  componentId: string | null;

  /** Human-readable slug; may change — re-match by `uid`. */
  formId: string;
  /** Default-language plain title. */
  title: string;
  /** Per-language title map. */
  titleI18n: I18nMap | null;
  /** Stable 8-char hex form identity. */
  uid: string | null;

  // Source-file metadata (MinIO-backed; no DB blob).
  fileName: string;
  fileSize: number;
  fileType: string;
  /** MinIO object key for the uploaded source document. */
  fileKey: string | null;

  status: WorkbenchFormStatus;
  serviceGroup: string | null;

  /** The flat field list — section sentinels + leaf fields (the `schema` column). */
  schema: FieldElement[];
  /** User-defined table columns associated with this form. */
  columns: ColumnDef[];
  /** Inline choice lists keyed by list name. */
  choiceLists: Record<string, ChoiceList>;
  /** Per-list metadata keyed by list name. */
  choiceListMeta: Record<string, ChoiceListMetaEntry>;

  // AI ingest annotations.
  detectedType: string | null;
  detectedLanguages: string[] | null;
  confidence: number | null;
  /** Count of leaf fields (excludes section sentinels). */
  fieldCount: number;
  analyzeError: string | null;

  role: FormEngineFormRole;

  /** Per-form PDF/print configuration. */
  pdfSettings: FormPdfSettings | null;

  currentVersion: number;

  // Reviewer Mode stamps.
  reviewerApproved: boolean;
  reviewerApprovedAt: string | null;
  reviewerApprovedBy: string | null;

  note: string | null;
  softDelete: boolean;
  createdAt: string;
  updatedAt: number;
}

// ─── Service ─────────────────────────────────────────────────────────────────

/**
 * A runtime tab/category grouping forms (N:N via `fe_service_form`) with
 * branding. Mirrors `fe_service`. `formIds` is the resolved junction (NOT a
 * column on the model — populated by the repository from `serviceForms`).
 */
export interface FormEngineService {
  id: string;
  projectId: string;
  componentId: string | null;
  name: string;
  description: string;
  isDefault: boolean;
  /** Branding — null means use the default. */
  color: string | null;
  icon: string | null;
  tabLabel: string | null;
  nameI18n: I18nMap | null;
  tabLabelI18n: I18nMap | null;
  descriptionI18n: I18nMap | null;
  /** Workbench-form ids assigned to this service (the resolved N:N matrix). */
  formIds: string[];
  createdAt: string;
  updatedAt: number;
}

// ─── Component ───────────────────────────────────────────────────────────────

/** A top-level grouping under a project. Mirrors `fe_component`. */
export interface FormEngineComponent {
  id: string;
  projectId: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  /** Seeds the per-component `common-fields` workbench form. */
  commonFields: FieldElement[];
  /** Dashboard "Active" pill; inactive components are hidden from authoring. */
  active: boolean;
  createdAt: string;
  updatedAt: number;
}

// ─── Project ─────────────────────────────────────────────────────────────────

/** The singleton project row. Mirrors `fe_project`. */
export interface FormEngineProject {
  id: string;
  name: string;
  code: string;
  description: string;
  /** Language codes, e.g. `["en","fr","es","bg"]`. */
  languages: string[];
  defaultLanguage: string;
  activeComponentId: string | null;
  createdAt: string;
  updatedAt: number;
}

// ─── Versioning & undo (authoring history) ───────────────────────────────────

/**
 * A workbench-form snapshot taken on an explicit save (the editor's History
 * drawer). Mirrors `fe_form_version`. NOTE (Phase 2a alignment vs master): the
 * new model uses a uuid `id` (was numeric), a `schema` column (was `fields`),
 * adds `columns`/`label`/`createdBy`, and uses `createdAt` (was `savedAt`).
 */
export interface FormEngineFormVersion {
  id: string;
  formId: string;
  version: number;
  schema: FieldElement[];
  columns: ColumnDef[];
  choiceLists: Record<string, ChoiceList>;
  /** Short author-facing label (e.g. an i18n key). */
  label: string | null;
  notes: string;
  changeSummary: Record<string, unknown> | null;
  createdAt: string;
  createdBy: string | null;
}

/** A single entry in the per-field undo log. Mirrors `fe_undo_log`. */
export interface FormEngineFormUndoLogEntry {
  id: string;
  formId: string;
  /** Authoring user id (denormalised; no FK). */
  userId: string | null;
  userName: string | null;
  opType: string;
  /** 8-char hex of the affected field. */
  fieldUid: string | null;
  beforeState: Record<string, unknown> | null;
  afterState: Record<string, unknown> | null;
  description: string;
  isUndone: boolean;
  createdAt: string;
}

// ─── Package (the publish artifact / Form Engine package) ────────────────────
//
// The publish artifact assembled by the "Publish to runtime" pipeline (Phase 3
// builds the builder; the contract lives here so producer + consumer share it).
// A MULTI-form package — distinct from the single-form marketplace `.ga10form`
// transfer envelope (`ga10formSchema` in marketplace.ts). The Form Engine
// PACKAGE schema (`formEnginePackageSchema`) is the ONE canonical package
// schema in the repo.

/** Package metadata block. */
export interface FormEnginePackageMeta {
  /** Package format version, e.g. `"0.4.0"`. */
  version: string;
  name: string;
  /** UTC ISO-8601 wall-clock when the package was built. */
  generatedAt: string;
  projectId: string;
  /** Producer app version — informational only. */
  formEngineVersion?: string;
}

/** A service entry inside a package. */
export interface PackageService {
  uid: string;
  serviceKey: string;
  name: string;
  description?: string;
  color?: string | null;
  icon?: string | null;
  tabLabel?: string | null;
  /** The authoritative N:N matrix — a list of `formId`s (NOT uids). */
  forms: string[];
  sortOrder: number;
}

/** A form entry inside a package. */
export interface PackageForm {
  /** 8-char hex stable identity. */
  uid: string;
  formId: string;
  name: string;
  serviceKey?: string | null;
  componentId?: string | null;
  role: FormEngineFormRole;
  /** The flat field list. */
  schema: FieldElement[];
  /** Legacy name-keyed common-field refs `{ formFieldName: commonFieldName }`. */
  commonFieldRefs?: Record<string, string>;
  /** Canonical uid-keyed common-field refs `{ formFieldUid: generalInfoFieldUid }`. */
  commonFieldRefsUid?: Record<string, string>;
  /** `{ fieldUid: currentFieldKey }` snapshot for the rename migration. */
  fieldUidMap?: Record<string, string>;
}

/** One catalog item row inside a package — one row per (value × language). */
export interface PackageCatalogItem {
  uid: string;
  value: string;
  label: string;
  lang: string;
  order: number;
}

/** A catalog entry inside a package. */
export interface PackageCatalog {
  uid: string;
  code: string;
  name?: string;
  editable: boolean;
  items: PackageCatalogItem[];
  title?: string;
  note?: string;
}

/**
 * The i18n translation tree:
 *   i18n[lang][namespace][scope][key] = string | nested.
 * Scopes: forms / formFields / formSections / services / catalogs.
 */
export type PackageI18nTree = Record<
  string,
  Record<string, Record<string, unknown>>
>;

/** Optional package warnings block. */
export interface PackageWarnings {
  duplicateFormIds?: string[];
}

/**
 * The full publish artifact — `{ package, services, forms, catalogs, i18n }`.
 * `_warnings` is only present when there is something to warn about.
 */
export interface FormEnginePackage {
  package: FormEnginePackageMeta;
  services: PackageService[];
  forms: PackageForm[];
  catalogs: PackageCatalog[];
  i18n: PackageI18nTree;
  _warnings?: PackageWarnings;
}
