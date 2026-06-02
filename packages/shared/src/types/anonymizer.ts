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

/** How the worker clears a field: replace with the literal, or set null (for non-string columns). */
export type RedactStrategy = 'string' | 'null';

export interface AnonymizerFieldDef {
  /** Real Prisma field name on the model. */
  name: string;
  /** Flagged by the static PII map (default selection when AI is off). */
  pii: boolean;
  /** Redaction strategy used by the worker. */
  redact: RedactStrategy;
}

export const REDACT_VALUE = '[REDACTED]';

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
    { name: 'firstName', pii: true, redact: 'string' },
    { name: 'lastName', pii: true, redact: 'string' },
    { name: 'email', pii: true, redact: 'string' },
    { name: 'username', pii: true, redact: 'string' },
    { name: 'password', pii: true, redact: 'string' },
    { name: 'birthDate', pii: true, redact: 'null' },
    { name: 'photo', pii: true, redact: 'string' },
    { name: 'genderCt', pii: false, redact: 'null' },
    { name: 'gradeLevel', pii: false, redact: 'null' },
    { name: 'cityCt', pii: false, redact: 'null' },
    { name: 'teacherCt', pii: false, redact: 'string' },
  ],
  user: [
    { name: 'firstName', pii: true, redact: 'string' },
    { name: 'lastName', pii: true, redact: 'string' },
    { name: 'email', pii: true, redact: 'string' },
    { name: 'username', pii: true, redact: 'string' },
    { name: 'password', pii: true, redact: 'string' },
    { name: 'phone', pii: true, redact: 'string' },
    { name: 'address', pii: true, redact: 'string' },
    { name: 'birthDate', pii: true, redact: 'null' },
    { name: 'profileImage', pii: true, redact: 'string' },
  ],
  office: [
    { name: 'address', pii: true, redact: 'string' },
    { name: 'addressStreet', pii: true, redact: 'string' },
    { name: 'addressPostalCode', pii: true, redact: 'string' },
    { name: 'addressCity', pii: true, redact: 'string' },
    { name: 'phone', pii: true, redact: 'string' },
    { name: 'gpsCoordinates', pii: true, redact: 'string' },
    { name: 'notes', pii: true, redact: 'string' },
  ],
};

export interface AnonymizerTemplate {
  id: 'basic' | 'full' | 'identity';
  /** PrimeIcons suffix. */
  icon: string;
  /** Field names, or 'ALL' to mean every field of the active type. */
  fields: string[] | 'ALL';
}

export const ANONYMIZER_TEMPLATES: AnonymizerTemplate[] = [
  { id: 'basic', icon: 'pi-shield', fields: ['email', 'phone', 'username', 'password', 'birthDate'] },
  { id: 'full', icon: 'pi-trash', fields: 'ALL' },
  { id: 'identity', icon: 'pi-user', fields: ['firstName', 'lastName', 'birthDate', 'photo'] },
];

export function isAnonymizerEntityType(v: string): v is AnonymizerEntityType {
  return (ANONYMIZER_ENTITY_TYPES as readonly string[]).includes(v);
}

/** Valid field names for a type. */
export function fieldNamesFor(entityType: AnonymizerEntityType): string[] {
  return ANONYMIZER_FIELDS[entityType].map((f) => f.name);
}

/** Field names flagged PII by the static map. */
export function staticPiiFieldsFor(entityType: AnonymizerEntityType): string[] {
  return ANONYMIZER_FIELDS[entityType].filter((f) => f.pii).map((f) => f.name);
}

/** Keep only field names that exist on the type (silently drops the rest, spec §6.2). */
export function intersectFields(entityType: AnonymizerEntityType, names: string[]): string[] {
  const valid = new Set(fieldNamesFor(entityType));
  return names.filter((n) => valid.has(n));
}

/** Build the Prisma update payload to redact the given fields for a type. */
export function buildRedactionUpdate(
  entityType: AnonymizerEntityType,
  fields: string[],
): { update: Record<string, unknown>; redacted: string[] } {
  const defs = new Map(ANONYMIZER_FIELDS[entityType].map((f) => [f.name, f]));
  const update: Record<string, unknown> = {};
  const redacted: string[] = [];
  for (const name of fields) {
    const def = defs.get(name);
    if (!def) continue;
    update[name] = def.redact === 'null' ? null : REDACT_VALUE;
    redacted.push(name);
  }
  return { update, redacted };
}
