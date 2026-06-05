// REG-001 / REG-006 — server-side sync registry.
//
// Single source of truth on the server for which entity types may be synced,
// which fields are writable, the office-scope predicate that gates access, and
// (for the 5 CRITICAL entities) the per-entity `apply` function. The client
// mirror lives in `src/lib/sync/sync-registry.ts` (client cannot be imported
// here — server/* must not import lib/*). Both sides derive their allowed
// entity-type names from the shared `SyncEntityTypeV2` enum and declare the same
// `readOnly` flags so they cannot drift silently; the runtime guards enforce it.
//
// Entity tiers:
//  - CRITICAL (read+write): beneficiary (3-way merge in sync.service), plus
//    formResponse, beneficiaryFormAssignment, dms, subjectConsentAcceptance —
//    each with an `apply` function wired in F6 (REG-002..REG-005).
//  - USEFUL (read-only cache): library, catalog, catalogItem, formDefinition,
//    addressBook, translationKey, translationValue, formEngineTranslation. These
//    are pulled into the offline cache but reject write ops (REG-006).
import type { SyncEntityTypeV2 } from '@ga10/shared';
import type { SyncEntityApply } from './sync-apply-types';
import { applyFormResponseOp } from './sync-form-response.service';
import { applyBFAOp } from './sync-bfa.service';
import { applyDmsOp } from './sync-dms.service';
import { applyConsentOp } from './sync-consent.service';

/** Office-scope claims the predicate inspects. */
export interface SyncAccessClaims {
  roles: string[];
  officeIds: string[];
}

/** Minimal row shape the predicate inspects (only office scoping). */
export interface SyncAccessRow {
  officeId: string | null;
}

export interface SyncEntityServerConfig {
  /** Whitelisted writable fields. Anything else in `op.fields` is dropped. */
  fields: readonly string[];
  /** Office-scope predicate — false means the caller can't touch this row. */
  canAccess: (claims: SyncAccessClaims, row: SyncAccessRow) => boolean;
  /** Whether the apply path for this entity is wired up yet. */
  implemented: boolean;
  /** Ticket that wires up the apply path (for the NotImplementedError message). */
  implementedBy: string;
  /**
   * USEFUL read-only cache entity (REG-006). Pulled into the offline cache but
   * write ops are rejected: `applyOp` drops them rather than mutating server
   * state. Mirrored on the client registry so the engine never enqueues a write.
   */
  readOnly?: boolean;
  /**
   * Per-entity apply function (REG-002..REG-005). Runs INSIDE the transaction
   * opened by `sync.service.applyOp`. `beneficiary` keeps its bespoke 3-way
   * merge inline in `sync.service` and therefore declares no `apply` here.
   */
  apply?: SyncEntityApply;
  /**
   * SYN-006 — cascade dependency. When set, a create/update op for this entity
   * is dropped with reason `parent_not_found` if the referenced parent row does
   * not exist (or is soft-deleted) on the server. FIFO ordering by `authoredAt`
   * normally applies the parent first; this guards the race where it does not.
   */
  parentEntityType?: ParentEntityType;
  /** The field in `op.fields` that holds the parent's id (e.g. `beneficiaryId`). */
  parentEntityIdField?: string;
}

/**
 * Parent entity types a cascade check can reference. Today only `beneficiary`
 * is a sync parent; kept as a named type so adding parents is type-checked.
 */
export type ParentEntityType = 'beneficiary';

/**
 * The 5 CRITICAL syncable entities (full read+write).
 */
export type CriticalSyncEntityType = Extract<
  SyncEntityTypeV2,
  'beneficiary' | 'formResponse' | 'beneficiaryFormAssignment' | 'dms' | 'subjectConsentAcceptance'
>;

/**
 * The 8 USEFUL read-only cache entities (REG-006).
 */
export type UsefulSyncEntityType = Extract<
  SyncEntityTypeV2,
  | 'library'
  | 'catalog'
  | 'catalogItem'
  | 'formDefinition'
  | 'addressBook'
  | 'translationKey'
  | 'translationValue'
  | 'formEngineTranslation'
>;

/** Office-scope predicate shared by office-scoped entities. */
function officeScoped(claims: SyncAccessClaims, row: SyncAccessRow): boolean {
  if (claims.officeIds.includes('*')) return true;
  if (!row.officeId) return false;
  return claims.officeIds.includes(row.officeId);
}

/** Any authenticated user — used by entities with no office column. */
function anyAuthenticated(): boolean {
  return true;
}

/** Read-only USEFUL config factory — empty field set, no apply, read-only. */
function readOnlyEntity(): SyncEntityServerConfig {
  return {
    fields: [],
    canAccess: anyAuthenticated,
    implemented: true,
    implementedBy: 'F6/REG-006',
    readOnly: true,
  };
}

export const SYNC_REGISTRY: Record<SyncEntityTypeV2, SyncEntityServerConfig> = {
  // ─── CRITICAL ───────────────────────────────────────────────────────────────
  beneficiary: {
    fields: [
      'firstName',
      'lastName',
      'email',
      'genderCt',
      'gradeLevel',
      'cityCt',
      'teacherCt',
      'birthDate',
      'photo',
      'status',
      'officeId',
    ] as const,
    canAccess: officeScoped,
    implemented: true,
    implementedBy: 'F0/REG-001',
    // beneficiary uses the bespoke 3-way merge inline in sync.service.ts.
  },
  formResponse: {
    fields: ['beneficiaryId', 'formDefinitionId', 'values', 'status', 'submittedAt', 'officeId'] as const,
    canAccess: officeScoped,
    implemented: true,
    implementedBy: 'F6/REG-002',
    apply: applyFormResponseOp,
    parentEntityType: 'beneficiary',
    parentEntityIdField: 'beneficiaryId',
  },
  beneficiaryFormAssignment: {
    fields: ['beneficiaryId', 'formDefinitionId', 'status', 'assignedAt', 'officeId'] as const,
    canAccess: officeScoped,
    implemented: true,
    implementedBy: 'F6/REG-003',
    apply: applyBFAOp,
    parentEntityType: 'beneficiary',
    parentEntityIdField: 'beneficiaryId',
  },
  dms: {
    fields: ['beneficiaryId', 'fileName', 'fileMime', 'fileSize', 'fileKey', 'parseStatus', 'officeId'] as const,
    canAccess: officeScoped,
    implemented: true,
    implementedBy: 'F6/REG-004',
    apply: applyDmsOp,
    parentEntityType: 'beneficiary',
    parentEntityIdField: 'beneficiaryId',
  },
  subjectConsentAcceptance: {
    // Legal-critical, immutable. No office column → any authenticated user may
    // write; idempotency is enforced by the identity unique index (REG-005).
    fields: ['subjectId', 'model', 'agreementId', 'translationId', 'acceptedAt', 'ip'] as const,
    canAccess: anyAuthenticated,
    implemented: true,
    implementedBy: 'F6/REG-005',
    apply: applyConsentOp,
  },

  // ─── USEFUL (read-only cache, REG-006) ───────────────────────────────────────
  library: readOnlyEntity(),
  catalog: readOnlyEntity(),
  catalogItem: readOnlyEntity(),
  formDefinition: readOnlyEntity(),
  addressBook: readOnlyEntity(),
  translationKey: readOnlyEntity(),
  translationValue: readOnlyEntity(),
  formEngineTranslation: readOnlyEntity(),
};

/** The CRITICAL entity-type names, derived from the registry. */
export const CRITICAL_ENTITY_TYPES = (Object.keys(SYNC_REGISTRY) as SyncEntityTypeV2[]).filter(
  (t) => !SYNC_REGISTRY[t].readOnly,
) as CriticalSyncEntityType[];

/** The USEFUL (read-only) entity-type names, derived from the registry. */
export const USEFUL_ENTITY_TYPES = (Object.keys(SYNC_REGISTRY) as SyncEntityTypeV2[]).filter(
  (t) => SYNC_REGISTRY[t].readOnly,
) as UsefulSyncEntityType[];

const EXPECTED_CRITICAL_ENTITY_TYPES: readonly CriticalSyncEntityType[] = [
  'beneficiary',
  'formResponse',
  'beneficiaryFormAssignment',
  'dms',
  'subjectConsentAcceptance',
];

const EXPECTED_USEFUL_ENTITY_TYPES: readonly UsefulSyncEntityType[] = [
  'library',
  'catalog',
  'catalogItem',
  'formDefinition',
  'addressBook',
  'translationKey',
  'translationValue',
  'formEngineTranslation',
];

export function isCriticalSyncEntity(type: string): type is CriticalSyncEntityType {
  return Object.hasOwn(SYNC_REGISTRY, type) && !SYNC_REGISTRY[type as SyncEntityTypeV2].readOnly;
}

export function isSyncEntity(type: string): type is SyncEntityTypeV2 {
  return Object.hasOwn(SYNC_REGISTRY, type);
}

export function isReadOnlySyncEntity(type: string): boolean {
  return Object.hasOwn(SYNC_REGISTRY, type) && SYNC_REGISTRY[type as SyncEntityTypeV2].readOnly === true;
}

/**
 * Runtime guard. Fails fast if the server registry is empty, does not declare
 * every CRITICAL/USEFUL entity the protocol expects, or a CRITICAL entity is
 * missing its apply path (drift between the shared enum and the registry).
 * Called once at app start.
 */
export function assertRegistryIntegrity(): void {
  const keys = Object.keys(SYNC_REGISTRY);
  if (keys.length === 0) {
    throw new Error('sync-registry: SYNC_REGISTRY is empty — refusing to start');
  }
  for (const expected of EXPECTED_CRITICAL_ENTITY_TYPES) {
    if (!Object.hasOwn(SYNC_REGISTRY, expected)) {
      throw new Error(
        `sync-registry: SYNC_REGISTRY is missing CRITICAL entity '${expected}' — client/server registry mismatch`,
      );
    }
    const entry = SYNC_REGISTRY[expected];
    if (!Array.isArray(entry.fields) || entry.fields.length === 0) {
      throw new Error(`sync-registry: entity '${expected}' declares no writable fields`);
    }
    // beneficiary applies inline; every other CRITICAL entity must wire `apply`.
    if (expected !== 'beneficiary' && typeof entry.apply !== 'function') {
      throw new Error(`sync-registry: CRITICAL entity '${expected}' has no apply function`);
    }
  }
  for (const expected of EXPECTED_USEFUL_ENTITY_TYPES) {
    if (!Object.hasOwn(SYNC_REGISTRY, expected)) {
      throw new Error(
        `sync-registry: SYNC_REGISTRY is missing USEFUL entity '${expected}' — client/server registry mismatch`,
      );
    }
    if (!SYNC_REGISTRY[expected].readOnly) {
      throw new Error(`sync-registry: USEFUL entity '${expected}' must be readOnly`);
    }
  }
}

// Fail fast at module load (i.e. when the app/route first imports the registry).
// A misconfigured or empty registry must never reach request handling.
assertRegistryIntegrity();
