// dataRepository — offline backend (DATA-002).
//
// Reads come from the Dexie `syncSnapshot` table (the server-truth mirror the
// pull cycle maintains). Writes are STAGED in the sync outbox via the engine's
// `queueOp` — the engine writes the op record AND the optimistic snapshot, so a
// subsequent offline `getOne/getMany` reflects the change immediately.
//
// The backend never touches `fetch`; it is the offline half of the
// connectivity-aware repository (`index.ts` / `selector.ts`).
import {
  type SyncSnapshotV2,
  getSnapshotV2,
  listSnapshots,
} from '@/lib/db/offline-db';
import { filterToSyncFields, isSyncableEntity } from '@/lib/sync/sync-registry';
import type {
  DataBackend,
  DataEventListener,
  DataFilter,
  DataRecord,
  SyncEntityTypeV2,
} from './types';

/** The minimal slice of the sync engine the offline backend needs to stage
 *  writes. Matches `QueueOpInput` from the worker protocol; injected so the
 *  backend stays testable without a live SharedWorker. */
export type QueueOpFn = (input: {
  entityType: SyncEntityTypeV2;
  entityId: string;
  kind: 'create' | 'update' | 'delete';
  fields: Record<string, unknown>;
  baseVersion: number | null;
  clientMeta?: { surface: string; route: string };
}) => Promise<string>;

export interface OfflineBackendDeps {
  /** Stages an op in the outbox (the engine also writes the optimistic snapshot). */
  queueOp: QueueOpFn;
}

/** Project a stored snapshot into a `DataRecord` (id + flattened data). */
function toRecord<T extends DataRecord>(snap: SyncSnapshotV2): T {
  return { ...snap.data, id: snap.entityId } as unknown as T;
}

/** Apply a `where` equality filter to a record's data. */
function matchesWhere(data: Record<string, unknown>, where?: DataFilter['where']): boolean {
  if (!where) return true;
  for (const [k, v] of Object.entries(where)) {
    if (v === null || v === undefined) continue;
    if (data[k] !== v) return false;
  }
  return true;
}

/** In-memory text search across string fields (offline has no FTS index). */
function matchesSearch(data: Record<string, unknown>, search?: string): boolean {
  if (!search) return true;
  const needle = search.toLowerCase();
  return Object.values(data).some(
    (val) => typeof val === 'string' && val.toLowerCase().includes(needle),
  );
}

export class OfflineDataBackend implements DataBackend {
  readonly mode = 'offline' as const;

  constructor(private readonly deps: OfflineBackendDeps) {}

  async getOne<T extends DataRecord = DataRecord>(
    entityType: SyncEntityTypeV2,
    id: string,
  ): Promise<T | null> {
    const snap = await getSnapshotV2(entityType, id);
    if (!snap || snap.softDeleted) return null;
    return toRecord<T>(snap);
  }

  async getMany<T extends DataRecord = DataRecord>(
    entityType: SyncEntityTypeV2,
    filter?: DataFilter,
  ): Promise<T[]> {
    const snaps = (await listSnapshots(
      entityType as never,
    )) as unknown as SyncSnapshotV2[];
    let rows = snaps.filter(
      (s) =>
        !s.softDeleted &&
        matchesWhere(s.data, filter?.where) &&
        matchesSearch(s.data, filter?.search),
    );
    // Stable order by entityId so paging is deterministic offline.
    rows.sort((a, b) => a.entityId.localeCompare(b.entityId));
    if (filter?.limit !== undefined && filter.limit >= 0) {
      rows = rows.slice(0, filter.limit);
    }
    return rows.map((s) => toRecord<T>(s));
  }

  async upsert<T extends DataRecord = DataRecord>(
    entityType: SyncEntityTypeV2,
    entity: T,
  ): Promise<T> {
    const { id, ...rest } = entity;
    const entityId = typeof id === 'string' && id.length > 0 ? id : crypto.randomUUID();
    const kind: 'create' | 'update' = typeof id === 'string' && id.length > 0 ? 'update' : 'create';

    // Restrict to registry-allowed fields where the entity is in the registry;
    // unknown entities (not yet registered for offline CRUD) pass fields as-is.
    const rawFields = rest as Record<string, unknown>;
    const fields = isSyncableEntity(entityType)
      ? filterToSyncFields(entityType, rawFields)
      : rawFields;

    const existing = await getSnapshotV2(entityType, entityId);
    await this.deps.queueOp({
      entityType,
      entityId,
      kind,
      fields,
      baseVersion: existing?.version ?? null,
    });

    // The engine has written the optimistic snapshot; read it back so callers
    // see the merged row (fall back to the input if the snapshot is unavailable).
    const snap = await getSnapshotV2(entityType, entityId);
    if (snap) return toRecord<T>(snap);
    return { ...entity, id: entityId } as T;
  }

  async remove(entityType: SyncEntityTypeV2, id: string): Promise<void> {
    const existing = await getSnapshotV2(entityType, id);
    await this.deps.queueOp({
      entityType,
      entityId: id,
      kind: 'delete',
      fields: {},
      baseVersion: existing?.version ?? null,
    });
  }

  /**
   * Offline change notifications would come from a Dexie liveQuery / hook; the
   * F6 consumers wire that. For F1.5 this is a no-op returning an unsubscribe so
   * the contract is symmetric with the online backend.
   */
  subscribe(_entityType: SyncEntityTypeV2, _listener: DataEventListener): () => void {
    return () => {};
  }
}
