// Offline DB schema v2 — SyncEngine v3 op-log model.
//
// v1 stored generic "HTTP request to retry" rows; v3 stores structured ops
// instead (entity-aware, idempotent). v1 backward-compat exports below
// re-shape the old `enqueueOp({url,method,body,headers})` callers into
// no-ops to keep stale callers from crashing during the rollout. Once all
// callers move to the new sync registry, the v1 exports can be deleted.
import Dexie, { type Table, type Transaction } from 'dexie';
import type { SerializedFormDefinition, SyncEntityTypeV2 } from '@ga10/shared';
import type { NestedMessages } from '@/lib/utils/unflatten-keys';

// ─── Op-log entries (mirrors server SyncOp) ──────────────────────────────────

// Legacy engine entity type. Stays `beneficiary`-only in F0; the relocated
// engine (F1) switches to the wider `SyncEntityTypeV2` used by the v2 records
// below. Widening this alias now would force every legacy registry/consumer to
// enumerate all 13 types, which is out of scope for F0 (no engine/UI changes).
export type SyncEntityType = 'beneficiary';

/** Wide entity-type set used by the Sync v2 records (re-export for callers). */
export type { SyncEntityTypeV2 };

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

// ─── Sync v2 op-log record (04-DATA-MODELS §2) ───────────────────────────────
// The richer op record the relocated engine (F1) writes. `retries` is replaced
// by `attempts` + `attemptHistory`; `nextAttemptAt` drives the backoff queue.
// Declared in F0 so the v7 schema + migration are in place before F1.

export type SyncKind = 'create' | 'update' | 'delete';

export type SyncOpStatus = 'pending' | 'in_flight' | 'done' | 'error' | 'dead' | 'conflict';

export interface SyncOpRecordV2 {
  opId: string;
  entityType: SyncEntityTypeV2;
  entityId: string;
  kind: SyncKind;
  fields: Record<string, unknown>;
  baseVersion: number | null;
  authoredAt: number;
  deviceId: string;
  clientMeta?: { surface: string; route: string };
  // local lifecycle
  status: SyncOpStatus;
  attempts: number;
  attemptHistory: Array<{ at: number; error: string; code?: string }>;
  nextAttemptAt: number; // ms epoch; 0 = ASAP
  lastErrorCode?: string;
  inFlightSince?: number;
  createdAt: number;
  enqueuedFrom: 'ui' | 'retry' | 'backfill';
}

export interface SyncSnapshotV2 {
  entityType: SyncEntityTypeV2;
  entityId: string;
  version: number;
  lastSyncedAt: number;
  data: Record<string, unknown>;
  softDeleted?: boolean;
  freshness?: 'fresh' | 'stale' | 'conflicting';
}

export interface SyncConflictRowV2 {
  id: string;
  opId: string;
  entityType: SyncEntityTypeV2;
  entityId: string;
  field: string;
  baseValue: unknown;
  currentValue: unknown;
  proposedValue: unknown;
  baseVersion: number | null;
  currentVersion: number;
  detectedAt: number;
  resolvedAt: number | null;
  resolution?: 'kept_current' | 'accepted_proposed' | 'merged' | 'dropped';
}

export interface SyncAuditCacheRow {
  opId: string;
  resolvedAt: number;
  data?: Record<string, unknown>;
}

// ─── File upload queue (F5 reads these; tables declared in F0 v7) ────────────

export interface UploadOpRecordV2 {
  id: string;
  entityType: SyncEntityTypeV2; // 'dms' | 'library'
  entityId: string;
  opfsPath: string;
  fileName: string;
  fileMime: string;
  fileSize: number;
  status: 'pending' | 'in_flight' | 'done' | 'error' | 'dead';
  attempts: number;
  attemptHistory: Array<{ at: number; error: string }>;
  nextAttemptAt: number;
  presignedUrl?: string;
  presignedExpiresAt?: number;
  uploadedAt?: number;
  createdAt: number;
}

// ─── Device + tab registry (04-DATA-MODELS §2) ───────────────────────────────
// `isPrimary` / tabRegistry are vestigial under the SharedWorker engine (one
// instance per origin); only the dedicated-Worker fallback reads them. See
// 02-ARCHITECTURE §1.1.

export interface DeviceMeta {
  deviceId: string;
  userAgent: string;
  appVersion: string;
  createdAt: number;
  lastSeenAt: number;
  isPrimary: boolean;
}

export interface TabRegistryEntry {
  tabId: string;
  lastSeenAt: number;
  isPrimary: boolean;
}

export interface PushSubscriptionRecord {
  endpoint: string;
  p256dh: string;
  auth: string;
  subscribedAt: number;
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

// Cached i18n catalog per locale (DB published catalog merged over the static
// fallback), stamped with the published version number so the client re-fetches
// only when translations actually change.
export interface I18nCatalogRecord {
  lang: string;
  version: number;
  messages: NestedMessages;
  updatedAt: number;
}

class Ga10OfflineDb extends Dexie {
  // Op-log + snapshots. Typed against the legacy v1 record shapes so the
  // existing engine + helpers compile unchanged in F0. The v7 *schema* (index
  // strings) is already the v2 shape; F1 re-types these tables to the V2
  // records when it relocates the engine. Dexie persists any object shape
  // regardless of the declared TS type, so the v7 migration is unaffected.
  syncOp!: Table<SyncOpRecord, string>;
  syncOpDone!: Table<SyncOpRecord, string>;
  syncOpDead!: Table<SyncOpRecordV2, string>;
  syncSnapshot!: Table<SyncEntitySnapshot, [string, string]>;
  syncCursor!: Table<SyncCursor, string>;
  syncConflict!: Table<SyncConflictRow, string>;
  syncAuditCache!: Table<SyncAuditCacheRow, string>;
  // File upload queue (F5)
  uploadOp!: Table<UploadOpRecordV2, string>;
  uploadOpDead!: Table<UploadOpRecordV2, string>;
  // Device + tab
  deviceMeta!: Table<DeviceMeta, string>;
  tabRegistry!: Table<TabRegistryEntry, string>;
  // USEFUL caches
  formDraft!: Table<FormDraftRecord, string>;
  formDefinitions!: Table<FormDefinitionRecord, string>;
  libraryOffline!: Table<LibraryOfflineRecord, string>;
  profileConfigs!: Table<ProfileConfigOfflineRecord, string>;
  pushSubscription!: Table<PushSubscriptionRecord, string>;
  i18nCatalog!: Table<I18nCatalogRecord, string>;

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
    // ─── v7 (Sync v2) ─────────────────────────────────────────────────────
    // Adds the v2 op-log indexes (compound [entityType+status],
    // [status+nextAttemptAt]), the dead-letter + audit-cache tables, the file
    // upload queue, and device/tab registries. See 04-DATA-MODELS §1.
    this.version(7)
      .stores({
        syncOp:
          'opId, entityType, [entityType+status], [status+nextAttemptAt], authoredAt',
        syncOpDone: 'opId, entityType, [entityType+authoredAt]',
        syncOpDead: 'opId, entityType, detectedAt',
        syncSnapshot: '[entityType+entityId], entityType, version, lastSyncedAt',
        syncCursor: 'entityType',
        syncConflict: 'id, [entityType+entityId], resolvedAt, detectedAt',
        syncAuditCache: 'opId, resolvedAt',
        uploadOp: 'id, [entityType+entityId], status, [status+nextAttemptAt], createdAt',
        uploadOpDead: 'id, detectedAt',
        deviceMeta: 'deviceId',
        tabRegistry: 'tabId, [tabId+lastSeenAt]',
        formDraft: 'formKey, savedAt',
        formDefinitions: 'formId, cachedAt',
        libraryOffline: 'id, type, pinnedAt, lastFetchedAt',
        profileConfigs: 'id, formDefinitionId, [scopeType+scopeId], cachedAt',
        pushSubscription: 'endpoint',
      })
      .upgrade(migrateV6ToV7);
    // v8: client-side i18n catalog cache (DB-first translations; keyed by lang).
    this.version(8).stores({ i18nCatalog: 'lang' });
  }
}

// ─── v6 → v7 migration (04-DATA-MODELS §3 / SYN-001) ─────────────────────────
// Exported for unit testing with a seeded v6 database.
export async function migrateV6ToV7(tx: Transaction): Promise<void> {
  // 1. retries:int → attempts + attemptHistory; backfill nextAttemptAt/createdAt.
  await tx
    .table('syncOp')
    .toCollection()
    .modify((op: Record<string, unknown>) => {
      if (typeof op.retries === 'number') {
        op.attempts = op.retries;
        op.attemptHistory = [];
      }
      if (typeof op.attempts !== 'number') op.attempts = 0;
      if (!Array.isArray(op.attemptHistory)) op.attemptHistory = [];
      if (!op.nextAttemptAt) op.nextAttemptAt = 0;
      if (!op.createdAt) op.createdAt = op.authoredAt ?? Date.now();
      if (!op.enqueuedFrom) op.enqueuedFrom = 'ui';
      delete op.retries;
    });

  // 2. Soft-convert exhausted error ops to 'dead' (the engine moves them to
  //    syncOpDead on the next tick — migration only flips the status).
  await tx
    .table('syncOp')
    .where('status')
    .equals('error')
    .modify((op: Record<string, unknown>) => {
      if (typeof op.attempts === 'number' && op.attempts >= 5) op.status = 'dead';
    });

  // 3. Force a re-pull of form definitions (schema may have changed shape).
  await tx
    .table('formDefinitions')
    .toCollection()
    .modify((row: Record<string, unknown>) => {
      row.cachedAt = 0;
    });

  // 4. Seed deviceMeta from localStorage (creating a UUIDv4 if missing). Guard
  //    for non-browser/test environments where localStorage may be absent.
  let deviceId: string;
  try {
    deviceId = globalThis.localStorage?.getItem('ga10_device_id') ?? crypto.randomUUID();
    globalThis.localStorage?.setItem('ga10_device_id', deviceId);
  } catch {
    deviceId = crypto.randomUUID();
  }
  const now = Date.now();
  await tx.table('deviceMeta').put({
    deviceId,
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown',
    appVersion: '0.0.0',
    createdAt: now,
    lastSeenAt: now,
    isPrimary: true,
  } satisfies DeviceMeta);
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

// ─── Sync v2 op-log helpers (SYN-003) ────────────────────────────────────────
// The relocated `SyncEngineCore` (runs inside the SharedWorker) writes the
// richer `SyncOpRecordV2` shape and drives a backoff queue via `nextAttemptAt`.
// These live alongside the legacy v1 helpers above so existing main-thread
// callers (`useOfflineSync`, the old `SyncEngineV3` shim) keep compiling until
// they are retired. The Dexie tables are the same physical stores; only the
// declared TS record shape differs (Dexie persists any object shape).

/** Persist a freshly-authored v2 op into the outbox. */
export async function enqueueSyncOpV2(op: SyncOpRecordV2): Promise<void> {
  await getOfflineDb().syncOp.put(op as unknown as SyncOpRecord);
}

/**
 * Pending v2 ops eligible to flush *now* — status pending/error AND
 * `nextAttemptAt <= now`. Ordered by `authoredAt` so the server applies them
 * in causal order. Ops parked by backoff (future `nextAttemptAt`) are skipped.
 */
export async function listPendingSyncOpsV2(now: number = Date.now()): Promise<SyncOpRecordV2[]> {
  const db = getOfflineDb();
  const rows = (await db.syncOp
    .where('status')
    .anyOf(['pending', 'error'])
    .sortBy('authoredAt')) as unknown as SyncOpRecordV2[];
  return rows.filter((op) => (op.nextAttemptAt ?? 0) <= now);
}

/** Count of v2 ops not yet settled (pending/error/in_flight). */
export async function countUnsettledSyncOpsV2(): Promise<number> {
  return getOfflineDb()
    .syncOp.where('status')
    .anyOf(['pending', 'error', 'in_flight'])
    .count();
}

/** Move a successfully-applied v2 op to the done store. */
export async function markSyncOpDoneV2(opId: string, record: SyncOpRecordV2): Promise<void> {
  const db = getOfflineDb();
  await db.transaction('rw', db.syncOp, db.syncOpDone, async () => {
    await db.syncOpDone.put({ ...record, status: 'done' } as unknown as SyncOpRecord);
    await db.syncOp.delete(opId);
  });
}

/** Record a retryable failure: bump attempts, append history, set backoff. */
export async function markSyncOpErrorV2(
  opId: string,
  error: string,
  attempts: number,
  delayMs: number,
  code?: string,
): Promise<void> {
  const db = getOfflineDb();
  const existing = (await db.syncOp.get(opId)) as unknown as SyncOpRecordV2 | undefined;
  const history = existing?.attemptHistory ?? [];
  await db.syncOp.update(opId, {
    status: 'error',
    attempts,
    nextAttemptAt: Date.now() + delayMs,
    attemptHistory: [...history, { at: Date.now(), error, ...(code ? { code } : {}) }],
    ...(code ? { lastErrorCode: code } : {}),
  } as unknown as Partial<SyncOpRecord>);
}

/** Move an op that exhausted its retries to the dead-letter store. */
export async function markSyncOpDeadV2(opId: string, error: string): Promise<void> {
  const db = getOfflineDb();
  await db.transaction('rw', db.syncOp, db.syncOpDead, async () => {
    const existing = (await db.syncOp.get(opId)) as unknown as SyncOpRecordV2 | undefined;
    if (!existing) return;
    const dead: SyncOpRecordV2 = {
      ...existing,
      status: 'dead',
      attemptHistory: [...(existing.attemptHistory ?? []), { at: Date.now(), error }],
    };
    await db.syncOpDead.put(dead);
    await db.syncOp.delete(opId);
  });
}

/** Flag an op as conflicting; it stays in the outbox until the user resolves it. */
export async function markSyncOpConflictV2(opId: string): Promise<void> {
  await getOfflineDb().syncOp.update(opId, { status: 'conflict' } as unknown as Partial<SyncOpRecord>);
}

/** Mark an op in-flight (best-effort; used for the in_flight stall guard). */
export async function markSyncOpInFlightV2(opId: string): Promise<void> {
  await getOfflineDb().syncOp.update(opId, {
    status: 'in_flight',
    inFlightSince: Date.now(),
  } as unknown as Partial<SyncOpRecord>);
}

/** Upsert a v2 snapshot (server-truth mirror the offline UI reads). */
export async function upsertSnapshotV2(snapshot: SyncSnapshotV2): Promise<void> {
  await getOfflineDb().syncSnapshot.put(snapshot as unknown as SyncEntitySnapshot);
}

export async function getSnapshotV2(
  entityType: SyncEntityTypeV2,
  entityId: string,
): Promise<SyncSnapshotV2 | undefined> {
  return getOfflineDb().syncSnapshot.get([entityType, entityId]) as unknown as Promise<
    SyncSnapshotV2 | undefined
  >;
}

export async function getPullCursorV2(entityType: SyncEntityTypeV2): Promise<string | null> {
  const row = await getOfflineDb().syncCursor.get(entityType as unknown as SyncEntityType);
  return row?.since ?? null;
}

export async function setPullCursorV2(
  entityType: SyncEntityTypeV2,
  since: string | null,
): Promise<void> {
  await getOfflineDb().syncCursor.put({ entityType: entityType as unknown as SyncEntityType, since });
}

/** Upsert a v2 conflict row the user must resolve. */
export async function upsertConflictV2(row: SyncConflictRowV2): Promise<void> {
  await getOfflineDb().syncConflict.put(row as unknown as SyncConflictRow);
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

// ─── i18n catalog cache (DB-first translations) ──────────────────────────────

export async function getCachedCatalog(lang: string): Promise<I18nCatalogRecord | undefined> {
  return getOfflineDb().i18nCatalog.get(lang);
}

export async function putCachedCatalog(record: I18nCatalogRecord): Promise<void> {
  await getOfflineDb().i18nCatalog.put(record);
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
