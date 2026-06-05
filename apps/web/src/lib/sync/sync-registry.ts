// SyncEngine v3 — client-side registry of sync-eligible entity types.
//
// REG-006 — this mirrors the server registry (`server/services/sync-registry.ts`)
// and MUST stay in lock-step with it: the 5 CRITICAL (read+write) entities and
// the 8 USEFUL (read-only cache) entities are declared here with the same
// `readOnly` flags. The server's `assertRegistryIntegrity()` plus this module's
// `assertClientRegistryIntegrity()` fail fast if either side drifts from the
// shared `SyncEntityTypeV2` enum.
//
// Adding a new type means a new entry here PLUS the matching server entry.
import type { SyncEntityTypeV2 } from '@ga10/shared';

export interface SyncEntityConfig {
  /** Writable fields the engine may include in a SyncOp.fields payload. */
  fields: readonly string[];
  /** USEFUL read-only cache entity — the engine never enqueues a write op. */
  readOnly?: boolean;
}

export const SYNC_REGISTRY: Record<SyncEntityTypeV2, SyncEntityConfig> = {
  // ─── CRITICAL (read + write) ──────────────────────────────────────────────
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
  },
  formResponse: {
    fields: ['beneficiaryId', 'formDefinitionId', 'values', 'status', 'submittedAt', 'officeId'] as const,
  },
  beneficiaryFormAssignment: {
    fields: ['beneficiaryId', 'formDefinitionId', 'status', 'assignedAt', 'officeId'] as const,
  },
  dms: {
    fields: ['beneficiaryId', 'fileName', 'fileMime', 'fileSize', 'fileKey', 'parseStatus', 'officeId'] as const,
  },
  subjectConsentAcceptance: {
    fields: ['subjectId', 'model', 'agreementId', 'translationId', 'acceptedAt', 'ip'] as const,
  },

  // ─── USEFUL (read-only cache, REG-006) ────────────────────────────────────
  library: { fields: [], readOnly: true },
  catalog: { fields: [], readOnly: true },
  catalogItem: { fields: [], readOnly: true },
  formDefinition: { fields: [], readOnly: true },
  addressBook: { fields: [], readOnly: true },
  translationKey: { fields: [], readOnly: true },
  translationValue: { fields: [], readOnly: true },
  formEngineTranslation: { fields: [], readOnly: true },
};

const EXPECTED_ENTITY_TYPES: readonly SyncEntityTypeV2[] = [
  'beneficiary',
  'formResponse',
  'beneficiaryFormAssignment',
  'dms',
  'subjectConsentAcceptance',
  'library',
  'catalog',
  'catalogItem',
  'formDefinition',
  'addressBook',
  'translationKey',
  'translationValue',
  'formEngineTranslation',
];

const EXPECTED_READ_ONLY: readonly SyncEntityTypeV2[] = [
  'library',
  'catalog',
  'catalogItem',
  'formDefinition',
  'addressBook',
  'translationKey',
  'translationValue',
  'formEngineTranslation',
];

export function isSyncableEntity(type: string): type is SyncEntityTypeV2 {
  return Object.hasOwn(SYNC_REGISTRY, type);
}

/** True for USEFUL read-only cache entities — the engine must not enqueue writes. */
export function isReadOnlyEntity(type: SyncEntityTypeV2): boolean {
  return SYNC_REGISTRY[type].readOnly === true;
}

export function filterToSyncFields(
  type: SyncEntityTypeV2,
  fields: Record<string, unknown>,
): Record<string, unknown> {
  // Read-only entities have no writable field set; nothing to filter (and they
  // should never reach a write path). Writable entities keep only whitelisted
  // fields so a stale client can't smuggle server-only columns into an op.
  if (SYNC_REGISTRY[type].readOnly) return {};
  const allowed = new Set(SYNC_REGISTRY[type].fields);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (allowed.has(k)) out[k] = v;
  }
  return out;
}

/**
 * Client/server lock-step guard (REG-006). Fails fast if the client registry
 * does not declare every entity the shared enum expects, or if a USEFUL entity
 * is not flagged read-only. Mirrors the server's `assertRegistryIntegrity()`.
 */
export function assertClientRegistryIntegrity(): void {
  for (const expected of EXPECTED_ENTITY_TYPES) {
    if (!Object.hasOwn(SYNC_REGISTRY, expected)) {
      throw new Error(
        `sync-registry(client): missing entity '${expected}' — client/server registry mismatch`,
      );
    }
  }
  for (const expected of EXPECTED_READ_ONLY) {
    if (!SYNC_REGISTRY[expected].readOnly) {
      throw new Error(`sync-registry(client): USEFUL entity '${expected}' must be readOnly`);
    }
  }
}

assertClientRegistryIntegrity();
