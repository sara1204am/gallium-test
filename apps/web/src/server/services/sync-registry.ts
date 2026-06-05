// REG-001 — server-side sync registry.
//
// Single source of truth on the server for which entity types may be synced,
// which fields are writable, and the office-scope predicate that gates access.
// The client mirror lives in `src/lib/sync/sync-registry.ts` (client cannot be
// imported here — server/* must not import lib/*). Both sides derive their
// allowed entity-type names from the shared `SyncEntityTypeV2` enum so they
// cannot drift silently; `assertRegistryIntegrity()` enforces that the server
// declares every CRITICAL entity at boot.
//
// In F0 only `beneficiary` is fully implemented (its 3-way merge already
// exists). The other four CRITICAL entities are declared here with their field
// whitelists and access predicates but marked `implemented: false`; `applyOp`
// raises a NotImplementedError pointing at the F6 ticket until those services
// land (REG-002..REG-005).
import type { SyncEntityTypeV2 } from '@ga10/shared';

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
 * The 5 CRITICAL syncable entities. `library`, `catalog`, etc. (the USEFUL
 * read-only caches) are registered in F6 (REG-006) and are intentionally NOT
 * here yet.
 */
export type CriticalSyncEntityType = Extract<
  SyncEntityTypeV2,
  'beneficiary' | 'formResponse' | 'beneficiaryFormAssignment' | 'dms' | 'subjectConsentAcceptance'
>;

/** Office-scope predicate shared by office-scoped entities. */
function officeScoped(claims: SyncAccessClaims, row: SyncAccessRow): boolean {
  if (claims.officeIds.includes('*')) return true;
  if (!row.officeId) return false;
  return claims.officeIds.includes(row.officeId);
}

export const SYNC_REGISTRY: Record<CriticalSyncEntityType, SyncEntityServerConfig> = {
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
  },
  formResponse: {
    fields: ['beneficiaryId', 'formDefinitionId', 'values', 'status', 'submittedAt', 'officeId'] as const,
    canAccess: officeScoped,
    implemented: false,
    implementedBy: 'F6 — see REG-002',
    parentEntityType: 'beneficiary',
    parentEntityIdField: 'beneficiaryId',
  },
  beneficiaryFormAssignment: {
    fields: ['beneficiaryId', 'formDefinitionId', 'status', 'assignedAt', 'officeId'] as const,
    canAccess: officeScoped,
    implemented: false,
    implementedBy: 'F6 — see REG-003',
    parentEntityType: 'beneficiary',
    parentEntityIdField: 'beneficiaryId',
  },
  dms: {
    fields: ['beneficiaryId', 'fileName', 'fileMime', 'fileSize', 'fileKey', 'parseStatus', 'officeId'] as const,
    canAccess: officeScoped,
    implemented: false,
    implementedBy: 'F6 — see REG-004',
    parentEntityType: 'beneficiary',
    parentEntityIdField: 'beneficiaryId',
  },
  subjectConsentAcceptance: {
    fields: ['subjectId', 'consentVersion', 'acceptedAt', 'channel', 'officeId'] as const,
    canAccess: officeScoped,
    implemented: false,
    implementedBy: 'F6 — see REG-005',
  },
};

/** The CRITICAL entity-type names, derived from the registry keys. */
export const CRITICAL_ENTITY_TYPES = Object.keys(SYNC_REGISTRY) as CriticalSyncEntityType[];

const EXPECTED_CRITICAL_ENTITY_TYPES: readonly CriticalSyncEntityType[] = [
  'beneficiary',
  'formResponse',
  'beneficiaryFormAssignment',
  'dms',
  'subjectConsentAcceptance',
];

export function isCriticalSyncEntity(type: string): type is CriticalSyncEntityType {
  return Object.hasOwn(SYNC_REGISTRY, type);
}

/**
 * Runtime guard. Fails fast if the server registry is empty or does not declare
 * every CRITICAL entity the protocol expects (drift between the shared
 * `SyncEntityTypeV2` enum and the server registry). Called once at app start.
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
  }
}

// Fail fast at module load (i.e. when the app/route first imports the registry).
// A misconfigured or empty registry must never reach request handling.
assertRegistryIntegrity();
