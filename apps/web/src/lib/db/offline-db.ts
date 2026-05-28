// Offline DB schema v2 — SyncEngine v3 op-log model.
//
// v1 stored generic "HTTP request to retry" rows; v3 stores structured ops
// instead (entity-aware, idempotent). v1 backward-compat exports below
// re-shape the old `enqueueOp({url,method,body,headers})` callers into
// no-ops to keep stale callers from crashing during the rollout. Once all
// callers move to the new sync registry, the v1 exports can be deleted.
import Dexie, { type Table } from 'dexie';
import type { SerializedFormDefinition } from '@ga10/shared';

// ─── Op-log entries (mirrors server SyncOp) ──────────────────────────────────

export type SyncEntityType = 'beneficiary';

export interface SyncOpRecord {
  opId: string; // UUIDv7
  entityType: SyncEntityType;
  entityId: string;
  kind: 'create' | 'update' | 'delete';
  fields: Record<string, unknown>;
  baseVersion: number | null;
  authoredAt: number; // ms epoch
  deviceId: string;
  // Local-only fields below.
  status: 'pending' | 'syncing' | 'done' | 'error' | 'conflict';
  retries: number;
  errorMessage?: string;
}

// Cached server snapshot per entity — what the UI shows when offline.
export interface SyncEntitySnapshot {
  entityType: SyncEntityType;
  entityId: string;
  version: number;
  lastSyncedAt: number; // ms epoch
  data: Record<string, unknown>;
}

// Per-entity-type pull cursor.
export interface SyncCursor {
  entityType: SyncEntityType;
  since: string | null; // ISO timestamp last seen
}

// Local view of a server-side conflict the user must resolve.
export interface SyncConflictRow {
  id: string;
  opId: string;
  entityType: SyncEntityType;
  entityId: string;
  field: string;
  baseValue: unknown;
  currentValue: unknown;
  proposedValue: unknown;
  detectedAt: number;
  resolvedAt: number | null;
}

export interface FormDraftRecord {
  formKey: string;
  values: Record<string, unknown>;
  savedAt: number;
}

export interface FormDefinitionRecord {
  formId: string;
  definition: SerializedFormDefinition;
  cachedAt: number;
}

export interface LibraryOfflineRecord {
  id: string;
  name: string;
  type: string;
  fileMime: string | null;
  opfsPath: string;
  pinnedAt: number;
  fileSize: number;
}

export interface ProfileConfigOfflineRecord {
  id: string;
  formDefinitionId: string;
  scopeType: string;
  scopeId: string;
  cachedAt: number;
  data: Record<string, unknown>;
}

class Ga10OfflineDb extends Dexie {
  syncOp!: Table<SyncOpRecord, string>;
  syncOpDone!: Table<SyncOpRecord, string>;
  syncSnapshot!: Table<SyncEntitySnapshot, [string, string]>;
  syncCursor!: Table<SyncCursor, string>;
  syncConflict!: Table<SyncConflictRow, string>;
  formDraft!: Table<FormDraftRecord, string>;
  formDefinitions!: Table<FormDefinitionRecord, string>;
  libraryOffline!: Table<LibraryOfflineRecord, string>;
  profileConfigs!: Table<ProfileConfigOfflineRecord, string>;

  constructor() {
    super('ga10-offline');
    // v1 → v2: v1 had an `ops` table for URL-replay requests. We deprecate
    // it. Dexie's upgrade path drops the v1 store; the new tables below
    // become canonical from v2 onward.
    this.version(1).stores({ ops: '++id, status, createdAt' });
    this.version(2).stores({
      ops: null, // drop the v1 store
      syncOp: 'opId, entityType, status, authoredAt',
      syncOpDone: 'opId, entityType, authoredAt',
      syncSnapshot: '[entityType+entityId], entityType, version, lastSyncedAt',
      syncCursor: 'entityType',
      syncConflict: 'id, entityType, entityId, resolvedAt, detectedAt',
    });
    // v3: local form drafts (never synced to server)
    this.version(3).stores({ formDraft: 'formKey, savedAt' });
    // v4: cached form definitions for offline rendering
    this.version(4).stores({ formDefinitions: 'formId, cachedAt' });
    // v5: OPFS-pinned library items for offline access
    this.version(5).stores({ libraryOffline: 'id, type, pinnedAt' });
    // v6: cached profile configs for offline overlay rendering
    this.version(6).stores({
      profileConfigs: 'id, formDefinitionId, [scopeType+scopeId], cachedAt',
    });
  }
}

let _db: Ga10OfflineDb | null = null;

export function getOfflineDb(): Ga10OfflineDb {
  if (!_db) _db = new Ga10OfflineDb();
  return _db;
}

// ─── Op-log helpers ──────────────────────────────────────────────────────────

export async function enqueueSyncOp(op: SyncOpRecord): Promise<void> {
  await getOfflineDb().syncOp.put(op);
}

export async function listPendingSyncOps(): Promise<SyncOpRecord[]> {
  const db = getOfflineDb();
  return db.syncOp
    .where('status').anyOf(['pending', 'error'])
    .sortBy('authoredAt');
}

export async function countPendingSyncOps(): Promise<number> {
  return getOfflineDb().syncOp.where('status').anyOf(['pending', 'error']).count();
}

export async function markSyncOpDone(opId: string, record: SyncOpRecord): Promise<void> {
  const db = getOfflineDb();
  await db.transaction('rw', db.syncOp, db.syncOpDone, async () => {
    await db.syncOpDone.put({ ...record, status: 'done' });
    await db.syncOp.delete(opId);
  });
}

export async function markSyncOpError(opId: string, errorMessage: string, retries: number): Promise<void> {
  await getOfflineDb().syncOp.update(opId, { status: 'error', errorMessage, retries });
}

export async function markSyncOpConflict(opId: string): Promise<void> {
  await getOfflineDb().syncOp.update(opId, { status: 'conflict' });
}

// ─── Snapshots ───────────────────────────────────────────────────────────────

export async function upsertSnapshot(snapshot: SyncEntitySnapshot): Promise<void> {
  await getOfflineDb().syncSnapshot.put(snapshot);
}

export async function getSnapshot(
  entityType: SyncEntityType,
  entityId: string,
): Promise<SyncEntitySnapshot | undefined> {
  return getOfflineDb().syncSnapshot.get([entityType, entityId]);
}

export async function listSnapshots(entityType: SyncEntityType): Promise<SyncEntitySnapshot[]> {
  return getOfflineDb().syncSnapshot.where('entityType').equals(entityType).toArray();
}

// ─── Pull cursor ─────────────────────────────────────────────────────────────

export async function getPullCursor(entityType: SyncEntityType): Promise<string | null> {
  const row = await getOfflineDb().syncCursor.get(entityType);
  return row?.since ?? null;
}

export async function setPullCursor(entityType: SyncEntityType, since: string | null): Promise<void> {
  await getOfflineDb().syncCursor.put({ entityType, since });
}

// ─── Conflicts ───────────────────────────────────────────────────────────────

export async function upsertConflict(row: SyncConflictRow): Promise<void> {
  await getOfflineDb().syncConflict.put(row);
}

export async function listOpenConflicts(): Promise<SyncConflictRow[]> {
  return getOfflineDb().syncConflict.where('resolvedAt').equals(0).reverse().sortBy('detectedAt');
}

export async function markConflictResolved(id: string): Promise<void> {
  await getOfflineDb().syncConflict.update(id, { resolvedAt: Date.now() });
}

// ─── Deprecated v1 API — kept as no-ops so old callers don't crash ───────────
//
// Old code did `enqueueOp({ url, method, body, headers })` to queue a raw
// HTTP request for retry. With v3 the right way is via the sync registry
// (`enqueueSyncOp`). Keep these stubs until all callers are migrated.

export type SyncStatus = 'pending' | 'syncing' | 'done' | 'error';

export interface OfflineOp {
  id?: number;
  createdAt: number;
  url: string;
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body: string;
  headers: Record<string, string>;
  retries: number;
  status: SyncStatus;
  errorMessage?: string;
}

/** @deprecated Use enqueueSyncOp via the sync registry. */
export async function enqueueOp(_op: Omit<OfflineOp, 'id' | 'createdAt' | 'retries' | 'status'>): Promise<number> {
  // No-op — silently drop so legacy callers don't queue stale URL replays.
  return 0;
}

// ─── Form draft helpers (local-only, never synced) ───────────────────────────

export async function saveFormDraft(formKey: string, values: Record<string, unknown>): Promise<void> {
  await getOfflineDb().formDraft.put({ formKey, values, savedAt: Date.now() });
}

export async function loadFormDraft(formKey: string): Promise<Record<string, unknown> | null> {
  const row = await getOfflineDb().formDraft.get(formKey);
  return row?.values ?? null;
}

export async function clearFormDraft(formKey: string): Promise<void> {
  await getOfflineDb().formDraft.delete(formKey);
}

// ─── Cached form definitions (read-only mirror of server) ────────────────────

export async function putFormDefinitions(records: FormDefinitionRecord[]): Promise<void> {
  await getOfflineDb().formDefinitions.bulkPut(records);
}

export async function getCachedFormDefinition(formId: string): Promise<FormDefinitionRecord | undefined> {
  return getOfflineDb().formDefinitions.get(formId);
}

export async function getAllCachedFormDefinitions(): Promise<FormDefinitionRecord[]> {
  return getOfflineDb().formDefinitions.toArray();
}

export async function clearFormDefinitionsCache(): Promise<void> {
  await getOfflineDb().formDefinitions.clear();
}
/** @deprecated */
export async function listPendingOps(): Promise<OfflineOp[]> { return []; }
/** @deprecated */
export async function markOpDone(_id: number): Promise<void> {}
/** @deprecated */
export async function markOpError(_id: number, _msg: string, _retries: number): Promise<void> {}
/** @deprecated */
export async function countPendingOps(): Promise<number> { return countPendingSyncOps(); }
/** @deprecated */
export async function clearDoneOps(): Promise<void> {}
