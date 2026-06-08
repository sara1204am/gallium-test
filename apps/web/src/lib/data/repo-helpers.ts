// dataRepository — typed read helpers for closed domain interfaces (F6).
//
// `dataRepository.getMany<T>`/`getOne<T>` constrain `T extends DataRecord`,
// which requires an index signature. Most domain row types (`BeneficiaryRow`,
// `LibraryItem`, `Contact`, …) are closed interfaces without one. These helpers
// let the `@/lib/api/*` wrappers read those rows through the repository without
// sprinkling `as unknown as T` at every call site, while still routing
// online→API / offline→Dexie via the shared selector.
import { dataRepository } from './index';
import type { DataFilter, SyncEntityTypeV2 } from './types';

/** Read a collection through the repository, typed to a closed row interface. */
export async function repoGetMany<T>(
  entityType: SyncEntityTypeV2,
  filter?: DataFilter,
): Promise<T[]> {
  return (await dataRepository.getMany(entityType, filter)) as unknown as T[];
}

/** Read a single row through the repository, typed to a closed row interface. */
export async function repoGetOne<T>(
  entityType: SyncEntityTypeV2,
  id: string,
): Promise<T | null> {
  return (await dataRepository.getOne(entityType, id)) as unknown as T | null;
}
