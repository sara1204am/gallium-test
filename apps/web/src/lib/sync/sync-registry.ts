// SyncEngine v3 — client-side registry of sync-eligible entity types.
//
// Spec rule (TIER3_PLAN.md): "aditivo solo en módulos con add-offline-support
// skill explícito". Adding a new type means a new entry here PLUS the
// corresponding server-side entry in `server/services/sync.service.ts`.
import type { SyncEntityType } from '@/lib/db/offline-db';

export interface SyncEntityConfig {
  /** Writable fields the engine may include in a SyncOp.fields payload. */
  fields: readonly string[];
}

export const SYNC_REGISTRY: Record<SyncEntityType, SyncEntityConfig> = {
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
};

export function isSyncableEntity(type: string): type is SyncEntityType {
  return  Object.hasOwn(SYNC_REGISTRY, type);
}

export function filterToSyncFields(
  type: SyncEntityType,
  fields: Record<string, unknown>,
): Record<string, unknown> {
  const allowed = new Set(SYNC_REGISTRY[type].fields);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (allowed.has(k)) out[k] = v;
  }
  return out;
}
