// dataRepository — public entry (DATA-001).
//
// ADR-007: the single point of access for syncable entities. Components import
// `dataRepository` from here and never `fetch('/api/...')` directly for the 13
// syncable entity types. The repository dispatches each call to the online
// (HTTP) or offline (Dexie) backend based on connectivity.
//
// DATA-001 establishes the facade + online backend. The offline backend
// (DATA-002) and the connectivity-aware selector (DATA-003) are wired in by
// `createDataRepository` below: the selector is injected so this module has no
// hard dependency on the F2 connectivity store (which may not exist yet during
// the F1 phase) — it defaults to 'online' and degrades gracefully.
import type {
  DataBackend,
  DataEventListener,
  DataFilter,
  DataRecord,
  DataRepository,
  SyncEntityTypeV2,
} from './types';
import { onlineBackend } from './online-backend';

export * from './types';
export { onlineBackend, OnlineDataBackend } from './online-backend';

/** Picks the backend for the *current* connectivity state, per call. */
export type BackendSelector = () => 'online' | 'offline';

export interface DataRepositoryDeps {
  online: DataBackend;
  /** Provided by DATA-002; optional so DATA-001 can stand alone (online-only). */
  offline?: DataBackend;
  /** Provided by DATA-003; defaults to always-online. */
  selectBackend?: BackendSelector;
}

/**
 * Build a repository over the given backends + selector. Factored out so tests
 * can inject mock backends and a deterministic selector.
 */
export function createDataRepository(deps: DataRepositoryDeps): DataRepository {
  const pick = (): DataBackend => {
    const mode = deps.selectBackend?.() ?? 'online';
    if (mode === 'offline' && deps.offline) return deps.offline;
    return deps.online;
  };

  return {
    getOne<T extends DataRecord = DataRecord>(entityType: SyncEntityTypeV2, id: string) {
      return pick().getOne<T>(entityType, id);
    },
    getMany<T extends DataRecord = DataRecord>(
      entityType: SyncEntityTypeV2,
      filter?: DataFilter,
    ) {
      return pick().getMany<T>(entityType, filter);
    },
    upsert<T extends DataRecord = DataRecord>(entityType: SyncEntityTypeV2, entity: T) {
      return pick().upsert<T>(entityType, entity);
    },
    remove(entityType: SyncEntityTypeV2, id: string) {
      return pick().remove(entityType, id);
    },
    subscribe(entityType: SyncEntityTypeV2, listener: DataEventListener) {
      // Subscribe on whichever backend is active now. Consumers re-subscribe on
      // connectivity transitions (handled by the F6 hooks).
      return pick().subscribe(entityType, listener);
    },
  };
}

/**
 * The default repository singleton. In DATA-001 this is online-only; DATA-002
 * and DATA-003 rebind it with the offline backend and the connectivity-aware
 * selector via `configureDataRepository`.
 */
let _repository: DataRepository = createDataRepository({ online: onlineBackend });

/** Replace the active backends/selector (used by DATA-002/003 wiring + tests). */
export function configureDataRepository(deps: Partial<DataRepositoryDeps>): void {
  _repository = createDataRepository({
    online: deps.online ?? onlineBackend,
    offline: deps.offline,
    selectBackend: deps.selectBackend,
  });
}

export const dataRepository: DataRepository = {
  getOne: (entityType, id) => _repository.getOne(entityType, id),
  getMany: (entityType, filter) => _repository.getMany(entityType, filter),
  upsert: (entityType, entity) => _repository.upsert(entityType, entity),
  remove: (entityType, id) => _repository.remove(entityType, id),
  subscribe: (entityType, listener) => _repository.subscribe(entityType, listener),
};
