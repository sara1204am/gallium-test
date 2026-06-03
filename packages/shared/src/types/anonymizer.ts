// Shared anonymizer registry — single source of truth for both the web app
// (fields/detect endpoints, UI) and the worker (redaction). Field names are the
// REAL Prisma model fields; the prototype's mock fields (phone/nationalId/etc on
// beneficiary) do not all exist and are intentionally omitted.

export const ANONYMIZER_ENTITY_TYPES = ['beneficiary', 'user', 'office'] as const;
export type AnonymizerEntityType = (typeof ANONYMIZER_ENTITY_TYPES)[number];

/** Job/audit statuses. PENDING/QUEUED → DETECTING → REDACTING → DONE/FAILED. */
export const ANONYMIZER_STATUSES = [
  'PENDING',
  'QUEUED',
  'DETECTING',
  'REDACTING',
  'DONE',
  'FAILED',
] as const;
export type AnonymizerStatus = (typeof ANONYMIZER_STATUSES)[number];

/** Prisma column nullability — drives the default redaction when no preset
 *  is assigned (see ANONYMIZER_DEFAULT_BY_TYPE). 'string' = text column
 *  (replaceable with a literal); 'null' = nullable column (cleared to null). */
export type RedactStrategy = 'string' | 'null';

/** Per-field data type — drives the default value applied when the field has
 *  no preset assigned (spec §5). The `redact` strategy then handles how the
 *  value is persisted (string→literal vs. non-nullable→null). */
export const ANONYMIZER_DATA_TYPES = ['string', 'number', 'boolean', 'date', 'email', 'uuid'] as const;
export type AnonymizerDataType = (typeof ANONYMIZER_DATA_TYPES)[number];

/** Default redaction value per data type (spec §5). Used when a field has
 *  `kind: 'none'` in its AnonymizerFieldRule OR when the assigned preset's
 *  rule cannot be resolved (deleted/edited during processing). */
export const ANONYMIZER_DEFAULT_BY_TYPE: Record<AnonymizerDataType, string | number | boolean | null> = {
  string: '[ANONYMIZED]',
  number: 0,
  boolean: false,
  date: '1970-01-01',
  email: 'anonymized@example.com',
  uuid: '00000000-0000-0000-0000-000000000000',
};

export interface AnonymizerFieldDef {
  /** Real Prisma field name on the model. */
  name: string;
  /** Flagged by the static PII map (default selection when AI is off). */
  pii: boolean;
  /** Redaction strategy used by the worker when a literal is the value. */
  redact: RedactStrategy;
  /** Data type — drives the default value when no preset is assigned. */
  dataType: AnonymizerDataType;
}

export interface AnonymizerEntityTypeMeta {
  value: AnonymizerEntityType;
  /** PrimeIcons class suffix (e.g. `pi-users`). */
  icon: string;
  /** i18n key suffix under adminPages.anonymizer.entityTypes.* */
  labelKey: AnonymizerEntityType;
}

export const ANONYMIZER_ENTITY_TYPE_META: AnonymizerEntityTypeMeta[] = [
  { value: 'beneficiary', icon: 'pi-users', labelKey: 'beneficiary' },
  { value: 'user', icon: 'pi-user', labelKey: 'user' },
  { value: 'office', icon: 'pi-building', labelKey: 'office' },
];

/** Static field registry per entity type (real model fields only). */
export const ANONYMIZER_FIELDS: Record<AnonymizerEntityType, AnonymizerFieldDef[]> = {
  beneficiary: [
    { name: 'firstName', pii: true, redact: 'string', dataType: 'string' },
    { name: 'lastName', pii: true, redact: 'string', dataType: 'string' },
    { name: 'email', pii: true, redact: 'string', dataType: 'email' },
    { name: 'username', pii: true, redact: 'string', dataType: 'string' },
    { name: 'password', pii: true, redact: 'string', dataType: 'string' },
    { name: 'birthDate', pii: true, redact: 'null', dataType: 'date' },
    { name: 'photo', pii: true, redact: 'string', dataType: 'string' },
    { name: 'genderCt', pii: false, redact: 'null', dataType: 'string' },
    { name: 'gradeLevel', pii: false, redact: 'null', dataType: 'string' },
    { name: 'cityCt', pii: false, redact: 'null', dataType: 'string' },
    { name: 'teacherCt', pii: false, redact: 'string', dataType: 'string' },
  ],
  user: [
    { name: 'firstName', pii: true, redact: 'string', dataType: 'string' },
    { name: 'lastName', pii: true, redact: 'string', dataType: 'string' },
    { name: 'email', pii: true, redact: 'string', dataType: 'email' },
    { name: 'username', pii: true, redact: 'string', dataType: 'string' },
    { name: 'password', pii: true, redact: 'string', dataType: 'string' },
    { name: 'phone', pii: true, redact: 'string', dataType: 'string' },
    { name: 'address', pii: true, redact: 'string', dataType: 'string' },
    { name: 'birthDate', pii: true, redact: 'null', dataType: 'date' },
    { name: 'profileImage', pii: true, redact: 'string', dataType: 'string' },
  ],
  office: [
    { name: 'address', pii: true, redact: 'string', dataType: 'string' },
    { name: 'addressStreet', pii: true, redact: 'string', dataType: 'string' },
    { name: 'addressPostalCode', pii: true, redact: 'string', dataType: 'string' },
    { name: 'addressCity', pii: true, redact: 'string', dataType: 'string' },
    { name: 'phone', pii: true, redact: 'string', dataType: 'string' },
    { name: 'gpsCoordinates', pii: true, redact: 'string', dataType: 'string' },
    { name: 'notes', pii: true, redact: 'string', dataType: 'string' },
  ],
};

// ─── System presets (built-in, code-defined; not stored in DB) ────────────────

export type FakerCategory = 'random' | 'person' | 'internet' | 'date';

export interface AnonymizerSystemPreset {
  /** Stable id; matches the `rule` for ergonomic lookup. */
  id: string;
  /** Faker category — used to group the dropdown. */
  category: FakerCategory;
  /** Dot-path passed to `faker[cat][fn]()`. Validated server-side before eval. */
  rule: string;
  /** PrimeIcons class suffix. */
  icon: string;
  /** Output data type — used by the worker to coerce the result. */
  outputType: AnonymizerDataType;
}

/** Built-in system presets (spec §2). Read-only at runtime; surfaced in the
 *  Presets modal alongside the custom DB-backed presets. 10 entries covering
 *  random, person, internet and date categories. */
export const ANONYMIZER_SYSTEM_PRESETS: AnonymizerSystemPreset[] = [
  { id: 'random.numeric',   category: 'random',   rule: 'random.numeric',   icon: 'pi-hashtag',          outputType: 'string' },
  { id: 'random.uuid',      category: 'random',   rule: 'random.uuid',      icon: 'pi-key',              outputType: 'uuid' },
  { id: 'random.word',      category: 'random',   rule: 'random.word',      icon: 'pi-comment',          outputType: 'string' },
  { id: 'person.firstName', category: 'person',   rule: 'person.firstName', icon: 'pi-user',             outputType: 'string' },
  { id: 'person.lastName',  category: 'person',   rule: 'person.lastName',  icon: 'pi-user',             outputType: 'string' },
  { id: 'person.fullName',  category: 'person',   rule: 'person.fullName',  icon: 'pi-user',             outputType: 'string' },
  { id: 'internet.email',   category: 'internet', rule: 'internet.email',   icon: 'pi-envelope',         outputType: 'email' },
  { id: 'internet.url',     category: 'internet', rule: 'internet.url',     icon: 'pi-link',             outputType: 'string' },
  { id: 'date.past',        category: 'date',     rule: 'date.past',        icon: 'pi-calendar-minus',   outputType: 'date' },
  { id: 'date.birthdate',   category: 'date',     rule: 'date.birthdate',   icon: 'pi-calendar',         outputType: 'date' },
];

export type AnonymizerPresetRuleKind = 'none' | 'system' | 'custom';

/** Per-field rule assignment (spec §6). Sent in the job payload — never stored.
 *  `presetId` carries either the system preset id (when kind = 'system') or the
 *  custom preset's anonymizer_preset.id (when kind = 'custom'). */
export interface AnonymizerFieldRule {
  field: string;
  kind: AnonymizerPresetRuleKind;
  presetId?: string;
}

/** DB-backed custom preset (anonymizer_preset table). The `rule` is a faker
 *  dot-path; the worker validates it before invoking faker. */
export interface AnonymizerPreset {
  id: string;
  name: string;
  description: string | null;
  rule: string;
  icon: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

// ─── Validation helpers ──────────────────────────────────────────────────────

export function isAnonymizerEntityType(v: string): v is AnonymizerEntityType {
  return (ANONYMIZER_ENTITY_TYPES as readonly string[]).includes(v);
}

export function isAnonymizerSystemPresetId(v: string): boolean {
  return ANONYMIZER_SYSTEM_PRESETS.some((p) => p.id === v);
}

/** Convert a system preset id like `person.fullName` to an i18n-safe key
 *  segment like `person_fullName` (next-intl forbids dots in namespace keys). */
export function systemPresetI18nId(id: string): string {
  return id.replace(/\./g, '_');
}

/** Valid field names for a type. */
export function fieldNamesFor(entityType: AnonymizerEntityType): string[] {
  return ANONYMIZER_FIELDS[entityType].map((f) => f.name);
}

/** Field names flagged PII by the static map. */
export function staticPiiFieldsFor(entityType: AnonymizerEntityType): string[] {
  return ANONYMIZER_FIELDS[entityType].filter((f) => f.pii).map((f) => f.name);
}

/** Keep only field names that exist on the type (silently drops the rest). */
export function intersectFields(entityType: AnonymizerEntityType, names: string[]): string[] {
  const valid = new Set(fieldNamesFor(entityType));
  return names.filter((n) => valid.has(n));
}

/** Whitelist regex for a faker dot-path. Server-side validates every rule
 *  (system, custom, or preview) against this pattern before invoking faker. */
export const FAKER_RULE_REGEX = /^[a-z]+\.[a-zA-Z]+(?:\.[a-zA-Z]+)?$/;

export function isValidFakerRule(v: string): boolean {
  return FAKER_RULE_REGEX.test(v);
}
