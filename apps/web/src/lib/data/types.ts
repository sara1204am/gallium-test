// dataRepository — shared contracts (ADR-007, DATA-001).
//
// The `dataRepository` is the SINGLE point of access for syncable entities (see
// `.claude/rules/data-layer.md` and 11-PHASE-F6-ENTITIES). Components must never
// `fetch('/api/...')` directly for these entities — they go through the
// repository, which dispatches to an online backend (HTTP, consumed by TanStack
// Query at the UI layer) or an offline backend (Dexie `syncSnapshot` + the
// sync-engine outbox) based on connectivity.
//
// This module declares only the cross-backend types. The concrete backends live
// in `online-backend.ts` (DATA-001) and `offline-backend.ts` (DATA-002); the
// connectivity-aware facade lives in `selector.ts` / `index.ts` (DATA-003).
import type { SyncEntityTypeV2 } from '@ga10/shared';

export type { SyncEntityTypeV2 };

/** A row as the repository hands it back — an entity record keyed by `id`. */
export interface DataRecord {
  id: string;
  [key: string]: unknown;
}

/**
 * Query filter for `getMany`. `where` is an equality map applied to top-level
 * fields; `search`, `sort`, `limit`, and `cursor` map onto the existing list
 * endpoints' query params (online) or are applied in-memory (offline).
 */
export interface DataFilter {
  where?: Record<string, string | number | boolean | null>;
  search?: string;
  sort?: string;
  limit?: number;
  cursor?: string;
}

/** Events a backend publishes to repository subscribers. */
export type DataEvent =
  | { type: 'changed'; entityType: SyncEntityTypeV2; id: string }
  | { type: 'removed'; entityType: SyncEntityTypeV2; id: string }
  | { type: 'invalidated'; entityType: SyncEntityTypeV2 };

export type DataEventListener = (event: DataEvent) => void;

/**
 * The backend contract. Both the online (HTTP) and offline (Dexie) backends
 * implement this; the connectivity-aware repository (`index.ts`) selects one
 * per call via the `selector`.
 */
export interface DataBackend {
  readonly mode: 'online' | 'offline';
  getOne<T extends DataRecord = DataRecord>(
    entityType: SyncEntityTypeV2,
    id: string,
  ): Promise<T | null>;
  getMany<T extends DataRecord = DataRecord>(
    entityType: SyncEntityTypeV2,
    filter?: DataFilter,
  ): Promise<T[]>;
  upsert<T extends DataRecord = DataRecord>(
    entityType: SyncEntityTypeV2,
    entity: T,
  ): Promise<T>;
  remove(entityType: SyncEntityTypeV2, id: string): Promise<void>;
  subscribe(entityType: SyncEntityTypeV2, listener: DataEventListener): () => void;
}

/**
 * The public repository facade (ADR-007). Mirrors `DataBackend` but dispatches
 * online/offline per call. Generic `T` lets callers narrow to their domain row
 * type without the repository owning every entity's shape.
 */
export interface DataRepository {
  getOne<T extends DataRecord = DataRecord>(
    entityType: SyncEntityTypeV2,
    id: string,
  ): Promise<T | null>;
  getMany<T extends DataRecord = DataRecord>(
    entityType: SyncEntityTypeV2,
    filter?: DataFilter,
  ): Promise<T[]>;
  upsert<T extends DataRecord = DataRecord>(
    entityType: SyncEntityTypeV2,
    entity: T,
  ): Promise<T>;
  remove(entityType: SyncEntityTypeV2, id: string): Promise<void>;
  subscribe(entityType: SyncEntityTypeV2, listener: DataEventListener): () => void;
}

/**
 * Per-entity REST endpoint + list-shape config used by the online backend.
 *
 * F1.5 seeds the 5 CRITICAL entities' endpoints that already exist on the
 * server; F6 widens this to all 13 syncable entities when it wires the
 * per-entity migration tickets. `listKey` is the array property in the list
 * response envelope (e.g. `/api/beneficiaries` returns `{ rows, total }`).
 */
export interface EntityEndpoint {
  /** Collection path, e.g. `/api/beneficiaries`. */
  collection: string;
  /** Property holding the array in a list response (default: the body itself). */
  listKey?: string;
  /** Whether the collection mutation routes require the CSRF double-submit token. */
  csrf?: boolean;
}
