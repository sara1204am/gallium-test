// Form Engine — shared TypeScript types.
//
// Produced by FE-0 (Form Engine → Gallium integration). These are the
// contract types every Wave-1 agent codes against: UI components, Route
// Handlers, repositories, and the package builder all import from here.
//
// Zod schemas mirroring every type here live in
// `../schemas/form-engine.ts` — keep the two files in lockstep.
//
// Identity rule: `uid` (8-char hex) is the stable identity key on forms,
// fields, catalogs, and catalog items — it survives renames. `id`, `formId`,
// `serviceKey`, and `code` are display slugs and may change.

// ─── i18n primitives ─────────────────────────────────────────────────────────

/** A literal string keyed by language code, e.g. `{ en: "Name", fr: "Nom" }`. */
export type I18nMap = Record<string, string>;

// ─── Field-level types (the `schema[]` array of a form) ──────────────────────

/** Renderer field types a Form Engine leaf field can carry. */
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
  | 'calculate'
  | 'hidden';

/**
 * Field validators (package format v0.4). `constraint`/`relevant` are
 * XPath/XLSForm expressions evaluated at form-fill time.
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
  /** REQ-23: option retained for historical responses, suppressed from new captures. */
  deprecated?: boolean;
  /** REQ-23: ISO timestamp when this option was marked deprecated. */
  deprecatedAt?: string;
  /** REQ-23: human-readable reason surfaced in view/print modes. */
  deprecatedReason?: string;
  /** REQ-35: optional numeric score contributed by this option to the response total. */
  score?: number;
}

/** REQ-33: per-locale overrides for a single field's user-facing strings. */
export interface FieldTranslations {
  [locale: string]: {
    label?: string;
    placeholder?: string;
    helpText?: string;
    validationMessages?: Record<string, string>;
  };
}

/**
 * A leaf field — one input in a form's flat `schema[]` array.
 * `label` is an i18n translation key resolved against the package's i18n tree.
 */
export interface LeafField {
  type: FormEngineFieldType;
  /** Current field name. Display slug — NOT stable; use `uid` for identity. */
  key: string;
  /** Stable 8-char hex field identity; survives renames. */
  uid?: string;
  /** i18n translation key for the field label. */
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
  /** Inline choices (rare post-v0.3 — catalogs are preferred). */
  options?: FieldOption[];
  /** Numeric step (number fields). */
  step?: number;
  /** Decimal precision (number fields). */
  maxFractionDigits?: number;
  /** True when the source was `datetime`/`time` (datetime fields). */
  showTime?: boolean;
  /** Upload size cap in bytes (upload fields). */
  maxSize?: number;
  /** Accepted MIME / extension list (upload fields). */
  formats?: string[];
  /** Display-only text for `type: "message"` — an i18n key. */
  text?: string;
  /** Severity for `type: "message"`. */
  severity?: 'info' | 'warn' | 'error' | 'success';
  /** REQ-23: field retained for historical responses, suppressed from new captures. */
  deprecated?: boolean;
  /** REQ-23: ISO timestamp when this field was marked deprecated. */
  deprecatedAt?: string;
  /** REQ-23: human-readable reason surfaced in view/print modes. */
  deprecatedReason?: string;
  /** REQ-33: locale-keyed overrides for label / placeholder / help / validators. */
  translations?: FieldTranslations;
  /** REQ-31: cascading select dependency — selecting `dependsOn.field` filters the option set. */
  dependsOn?: {
    field: string;
    via?: string;
  };
  /** REQ-17 / REQ-24: per-field PDF/print options. */
  pdf?: {
    /** Omit this field from PDF export and the browser print view. */
    hidden?: boolean;
  };
}

/**
 * A section sentinel — an in-flow visual break marking the start of a group.
 * Sections are flat sentinels, not wrappers (no end markers).
 */
export interface SectionSentinel {
  type: 'title';
  /** i18n translation key for the section header. */
  text: string;
  style: 'section';
}

/**
 * One entry in a form's `schema[]` — either a leaf field or a section
 * sentinel. Discriminate on `type` (`'title'` ⇒ section).
 */
export type FieldElement = LeafField | SectionSentinel;

/** Narrowing guard: is this element a section sentinel? */
export function isSectionSentinel(el: FieldElement): el is SectionSentinel {
  return el.type === 'title';
}

/** Narrowing guard: is this element a leaf field? */
export function isLeafField(el: FieldElement): el is LeafField {
  return el.type !== 'title';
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

/** Logical data type of a workbench-form-managed column. */
export type ColumnType = 'text' | 'number' | 'date' | 'boolean' | 'select';

/**
 * A user-defined table column in the form builder. Columns are stored
 * inside the form schema JSON and bound to fields via `LeafField.linkedColumnKey`.
 */
export interface TableColumnDef {
  id: string;
  /** Display name; must be non-empty, unique within the form, and not a reserved keyword. */
  name: string;
  type: ColumnType;
  /** Keys of `LeafField`s currently bound to this column (denormalised for impact analysis). */
  linkedFieldKeys: string[];
}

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

/**
 * A form under authoring. JSONB-heavy by design. Mirrors
 * `form_engine_workbench_form`. Source documents live in MinIO — only file
 * metadata (`fileName`/`fileSize`/`fileType`) + the object key (`fileKey`)
 * are persisted; no BYTEA blob.
 */
export interface WorkbenchForm {
  id: string;
  projectId: string;
  componentId: string | null;
  serviceId: string | null;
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

  /** The flat XLSForm-shaped field list. */
  fields: FieldElement[];
  /** User-defined table columns associated with this form. */
  columns?: TableColumnDef[];
  /** Inline choice lists keyed by list name. */
  choiceLists: Record<string, FieldOption[]>;
  /** Per-list metadata keyed by list name. */
  choiceListMeta: Record<string, ChoiceListMetaEntry>;

  // AI ingest annotations.
  detectedType: string | null;
  detectedLanguages: string[] | null;
  confidence: number | null;
  analyzeError: string | null;
  /** Raw AI-emitted schema before refinement (nullable). */
  schema: FieldElement[] | null;

  role: FormEngineFormRole;
  currentVersion: number;

  // Reviewer Mode stamps.
  reviewerApproved: boolean;
  reviewerApprovedAt: string | null;
  reviewerApprovedBy: string | null;

  note: string | null;
  createdAt: string;
  updatedAt: string;
}

// ─── Catalog ─────────────────────────────────────────────────────────────────

/** One option in a catalog — multilingual labels keyed by language. */
export interface CatalogOption {
  /** Stable 8-char hex option identity. */
  uid: string;
  value: string;
  /** Per-language label map. */
  label: I18nMap;
  /** 0-indexed display order. */
  order?: number;
}

/**
 * A shared, multilingual choice list. Mirrors `form_engine_catalog`.
 * When `editable` is false consumers must NOT let users edit its options.
 */
export interface FormEngineCatalog {
  id: string;
  projectId: string;
  componentId: string | null;
  name: string;
  description: string;
  /** Stable 8-char hex catalog identity. */
  uid: string | null;
  options: CatalogOption[];
  /** `list_name` strings on forms that map to this catalog. */
  aliases: string[];
  editable: boolean;
  title: string | null;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

// ─── Service ─────────────────────────────────────────────────────────────────

/**
 * A tab/category with an N:N form-assignment matrix and branding.
 * Mirrors `form_engine_service`.
 */
export interface FormEngineService {
  id: string;
  projectId: string;
  componentId: string | null;
  name: string;
  description: string;
  /** Legacy compat field carried from Casper. */
  sharedFields: FieldElement[];
  isDefault: boolean;
  /** Branding — null means use the default. */
  color: string | null;
  icon: string | null;
  tabLabel: string | null;
  nameI18n: I18nMap | null;
  tabLabelI18n: I18nMap | null;
  descriptionI18n: I18nMap | null;
  /** Workbench-form ids assigned to this service (the N:N matrix). */
  formIds: string[];
  createdAt: string;
  updatedAt: string;
}

// ─── Component ───────────────────────────────────────────────────────────────

/** A top-level grouping — one per Gallium domain area. Mirrors `form_engine_component`. */
export interface FormEngineComponent {
  id: string;
  projectId: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  /** Seeds the per-component `common-fields` workbench form. */
  commonFields: FieldElement[];
  createdAt: string;
  updatedAt: string;
}

// ─── Project ─────────────────────────────────────────────────────────────────

/** The singleton project row. Mirrors `form_engine_project`. */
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
  updatedAt: string;
}

// ─── Package (the publish artifact / `.ga10form` Form Engine package) ────────
//
// The publish artifact. Authoritative spec: integration-guide §4–§6.
// This is a MULTI-form package — distinct from the single-form marketplace
// `.ga10form` transfer envelope (`ga10formSchema` in marketplace.ts). See the
// reconciliation note at the top of `../schemas/form-engine.ts`.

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

// ─── Versioning & undo (authoring history) ───────────────────────────────────

/** A workbench-form snapshot taken on an explicit save. */
export interface FormEngineFormVersion {
  id: number;
  formId: string;
  version: number;
  fields: FieldElement[];
  choiceLists: Record<string, FieldOption[]>;
  changeSummary: Record<string, unknown> | null;
  notes: string;
  savedAt: string;
}

/** A single entry in the per-field undo log. */
export interface FormEngineFormUndoLogEntry {
  id: number;
  formId: string;
  /** JWT `sub` of the authoring user. */
  userId: string | null;
  userName: string | null;
  createdAt: string;
  opType: string;
  /** 8-char hex of the affected field. */
  fieldUid: string | null;
  beforeState: Record<string, unknown> | null;
  afterState: Record<string, unknown> | null;
  description: string;
  isUndone: boolean;
}
