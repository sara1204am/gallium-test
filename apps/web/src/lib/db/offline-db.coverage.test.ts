// @vitest-environment jsdom
//
// offline-db coverage — the helpers the existing form-definition spec leaves
// untouched: snapshots, pull cursor, conflicts, the v2 op-log lifecycle
// (enqueue/list/done/error/dead/conflict/in_flight), the v6→v7 migration, form
// drafts, the i18n catalog cache, and the deprecated v1 no-ops. Uses the
// fake-indexeddb already wired in vitest.setup; each spec gets a fresh DB via
// vi.resetModules() + deleteDatabase.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SyncOpRecordV2 } from './offline-db';

async function load(): Promise<typeof import('./offline-db')> {
  vi.resetModules();
  return import('./offline-db');
}

function resetDb(): Promise<void> {
  const req = indexedDB.deleteDatabase('ga10-offline');
  return new Promise<void>((resolve) => {
    req.onsuccess = (): void => resolve();
    req.onerror = (): void => resolve();
    req.onblocked = (): void => resolve();
  });
}

function v2Op(over: Partial<SyncOpRecordV2> = {}): SyncOpRecordV2 {
  return {
    opId: 'op-1',
    entityType: 'beneficiary',
    entityId: 'b1',
    kind: 'update',
    fields: { firstName: 'Ada' },
    baseVersion: 1,
    authoredAt: Date.now(),
    deviceId: 'dev-1',
    status: 'pending',
    attempts: 0,
    attemptHistory: [],
    nextAttemptAt: 0,
    createdAt: Date.now(),
    enqueuedFrom: 'ui',
    ...over,
  };
}

beforeEach(resetDb);

describe('snapshots (v1)', () => {
  it('upserts, gets, and lists snapshots by entity type', async () => {
    const { upsertSnapshot, getSnapshot, listSnapshots } = await load();
    await upsertSnapshot({ entityType: 'beneficiary', entityId: 'b1', version: 1, lastSyncedAt: 1, data: { a: 1 } });
    await upsertSnapshot({ entityType: 'beneficiary', entityId: 'b2', version: 2, lastSyncedAt: 2, data: { a: 2 } });
    expect((await getSnapshot('beneficiary', 'b1'))?.version).toBe(1);
    expect((await listSnapshots('beneficiary')).map((s) => s.entityId).sort()).toEqual(['b1', 'b2']);
    expect(await getSnapshot('beneficiary', 'missing')).toBeUndefined();
  });
});

describe('pull cursor', () => {
  it('round-trips a cursor and defaults to null', async () => {
    const { getPullCursor, setPullCursor } = await load();
    expect(await getPullCursor('beneficiary')).toBeNull();
    await setPullCursor('beneficiary', '2026-01-01T00:00:00Z');
    expect(await getPullCursor('beneficiary')).toBe('2026-01-01T00:00:00Z');
  });
});

describe('conflicts (v1)', () => {
  it('lists only open conflicts and clears them on resolve', async () => {
    const { upsertConflict, listOpenConflicts, markConflictResolved } = await load();
    const base = {
      opId: 'o1',
      entityType: 'beneficiary' as const,
      entityId: 'b1',
      field: 'firstName',
      baseValue: 'a',
      currentValue: 'b',
      proposedValue: 'c',
      detectedAt: 1,
      resolvedAt: 0,
    };
    await upsertConflict({ ...base, id: 'k1' });
    await upsertConflict({ ...base, id: 'k2', detectedAt: 2 });
    expect(await listOpenConflicts()).toHaveLength(2);
    await markConflictResolved('k1');
    const open = await listOpenConflicts();
    expect(open.map((c) => c.id)).toEqual(['k2']);
  });
});

describe('v2 op-log lifecycle', () => {
  it('enqueues and lists only flush-eligible (unparked) pending ops', async () => {
    const { enqueueSyncOpV2, listPendingSyncOpsV2, countUnsettledSyncOpsV2 } = await load();
    await enqueueSyncOpV2(v2Op({ opId: 'ready', nextAttemptAt: 0 }));
    await enqueueSyncOpV2(v2Op({ opId: 'parked', nextAttemptAt: Date.now() + 60_000, status: 'error' }));
    const pending = await listPendingSyncOpsV2();
    expect(pending.map((o) => o.opId)).toEqual(['ready']);
    expect(await countUnsettledSyncOpsV2()).toBe(2);
  });

  it('markSyncOpDoneV2 moves the op to the done store', async () => {
    const { enqueueSyncOpV2, markSyncOpDoneV2, getOfflineDb } = await load();
    const op = v2Op({ opId: 'done-me' });
    await enqueueSyncOpV2(op);
    await markSyncOpDoneV2('done-me', op);
    const db = getOfflineDb();
    expect(await db.syncOp.get('done-me')).toBeUndefined();
    expect(await db.syncOpDone.get('done-me')).toBeDefined();
  });

  it('markSyncOpErrorV2 bumps attempts, appends history, and sets backoff', async () => {
    const { enqueueSyncOpV2, markSyncOpErrorV2, getOfflineDb } = await load();
    await enqueueSyncOpV2(v2Op({ opId: 'err', attemptHistory: [{ at: 1, error: 'old' }] }));
    const before = Date.now();
    await markSyncOpErrorV2('err', 'boom', 2, 5_000, 'E_NET');
    const op = (await getOfflineDb().syncOp.get('err')) as unknown as SyncOpRecordV2;
    expect(op.status).toBe('error');
    expect(op.attempts).toBe(2);
    expect(op.lastErrorCode).toBe('E_NET');
    expect(op.nextAttemptAt).toBeGreaterThanOrEqual(before + 5_000);
    expect(op.attemptHistory).toHaveLength(2);
  });

  it('markSyncOpDeadV2 moves the op to the dead-letter store', async () => {
    const { enqueueSyncOpV2, markSyncOpDeadV2, getOfflineDb } = await load();
    await enqueueSyncOpV2(v2Op({ opId: 'dead' }));
    await markSyncOpDeadV2('dead', 'exhausted');
    const db = getOfflineDb();
    expect(await db.syncOp.get('dead')).toBeUndefined();
    const dead = (await db.syncOpDead.get('dead')) as unknown as SyncOpRecordV2;
    expect(dead.status).toBe('dead');
    expect(dead.attemptHistory.at(-1)?.error).toBe('exhausted');
  });

  it('markSyncOpDeadV2 is a no-op when the op is gone', async () => {
    const { markSyncOpDeadV2, getOfflineDb } = await load();
    await markSyncOpDeadV2('ghost', 'x');
    expect(await getOfflineDb().syncOpDead.get('ghost')).toBeUndefined();
  });

  it('markSyncOpConflictV2 / markSyncOpInFlightV2 flip status', async () => {
    const { enqueueSyncOpV2, markSyncOpConflictV2, markSyncOpInFlightV2, getOfflineDb } = await load();
    await enqueueSyncOpV2(v2Op({ opId: 'a' }));
    await enqueueSyncOpV2(v2Op({ opId: 'b' }));
    await markSyncOpConflictV2('a');
    await markSyncOpInFlightV2('b');
    const db = getOfflineDb();
    expect(((await db.syncOp.get('a')) as unknown as SyncOpRecordV2).status).toBe('conflict');
    const b = (await db.syncOp.get('b')) as unknown as SyncOpRecordV2;
    expect(b.status).toBe('in_flight');
    expect(b.inFlightSince).toBeGreaterThan(0);
  });
});

describe('v2 snapshot / cursor / conflict helpers', () => {
  it('upserts and reads a v2 snapshot', async () => {
    const { upsertSnapshotV2, getSnapshotV2 } = await load();
    await upsertSnapshotV2({ entityType: 'beneficiary', entityId: 'b1', version: 4, lastSyncedAt: 9, data: { x: 1 } });
    expect((await getSnapshotV2('beneficiary', 'b1'))?.version).toBe(4);
  });

  it('round-trips a v2 pull cursor', async () => {
    const { setPullCursorV2, getPullCursorV2 } = await load();
    expect(await getPullCursorV2('dms')).toBeNull();
    await setPullCursorV2('dms', 'cur-1');
    expect(await getPullCursorV2('dms')).toBe('cur-1');
  });

  it('upserts a v2 conflict row', async () => {
    const { upsertConflictV2, getOfflineDb } = await load();
    await upsertConflictV2({
      id: 'c1',
      opId: 'o1',
      entityType: 'beneficiary',
      entityId: 'b1',
      field: 'f',
      baseValue: 1,
      currentValue: 2,
      proposedValue: 3,
      baseVersion: 1,
      currentVersion: 2,
      detectedAt: 1,
      resolvedAt: null,
    });
    expect(await getOfflineDb().syncConflict.get('c1')).toBeDefined();
  });
});

describe('legacy v1 markers + done-store move', () => {
  it('enqueueSyncOp / list / count / markDone / markError / markConflict', async () => {
    const { enqueueSyncOp, listPendingSyncOps, countPendingSyncOps, markSyncOpDone, markSyncOpError, markSyncOpConflict, getOfflineDb } =
      await load();
    // `nextAttemptAt` is present on every real op post-v7 — the v7 `syncOp`
    // schema indexes status only via the compound `[status+nextAttemptAt]`, so
    // rows missing that field are invisible to `.where('status')`.
    const rec = {
      opId: 'l1',
      entityType: 'beneficiary' as const,
      entityId: 'b1',
      kind: 'update' as const,
      fields: { a: 1 },
      baseVersion: 1,
      authoredAt: 10,
      deviceId: 'd',
      status: 'pending' as const,
      retries: 0,
      nextAttemptAt: 0,
    };
    await enqueueSyncOp(rec);
    await enqueueSyncOp({ ...rec, opId: 'l2', status: 'error', authoredAt: 20 });
    expect((await listPendingSyncOps()).map((o) => o.opId)).toEqual(['l1', 'l2']);
    expect(await countPendingSyncOps()).toBe(2);

    await markSyncOpError('l2', 'boom', 1);
    await markSyncOpConflict('l1');
    expect((await getOfflineDb().syncOp.get('l1'))?.status).toBe('conflict');

    await markSyncOpDone('l2', { ...rec, opId: 'l2' });
    expect(await getOfflineDb().syncOp.get('l2')).toBeUndefined();
    expect((await getOfflineDb().syncOpDone.get('l2'))?.status).toBe('done');
  });
});

describe('form drafts (local-only)', () => {
  it('saves, loads, and clears a draft', async () => {
    const { saveFormDraft, loadFormDraft, clearFormDraft } = await load();
    expect(await loadFormDraft('k')).toBeNull();
    await saveFormDraft('k', { a: 1 });
    expect(await loadFormDraft('k')).toEqual({ a: 1 });
    await clearFormDraft('k');
    expect(await loadFormDraft('k')).toBeNull();
  });
});

describe('i18n catalog cache', () => {
  it('puts and reads a cached catalog by lang', async () => {
    const { putCachedCatalog, getCachedCatalog } = await load();
    expect(await getCachedCatalog('en')).toBeUndefined();
    await putCachedCatalog({ lang: 'en', version: 3, messages: { a: 'b' }, updatedAt: 1 });
    expect((await getCachedCatalog('en'))?.version).toBe(3);
  });
});

describe('deprecated v1 no-ops', () => {
  it('return their documented no-op values without throwing', async () => {
    const { enqueueOp, listPendingOps, markOpDone, markOpError, countPendingOps, clearDoneOps } = await load();
    expect(await enqueueOp({ url: '/x', method: 'POST', body: '{}', headers: {} })).toBe(0);
    expect(await listPendingOps()).toEqual([]);
    await expect(markOpDone(1)).resolves.toBeUndefined();
    await expect(markOpError(1, 'e', 1)).resolves.toBeUndefined();
    await expect(clearDoneOps()).resolves.toBeUndefined();
    expect(await countPendingOps()).toBe(0);
  });
});

describe('migrateV6ToV7', () => {
  it('converts retries→attempts, dead-letters exhausted errors, resets defn cache, seeds deviceMeta', async () => {
    const Dexie = (await import('dexie')).default;
    const { migrateV6ToV7 } = await load();

    // Build a standalone v6-shaped DB so the migration runs against real rows.
    const db = new Dexie('migrate-test-v6v7');
    db.version(6).stores({
      syncOp: 'opId, status',
      formDefinitions: 'formId',
      deviceMeta: 'deviceId',
    });
    await db.open();
    await db.table('syncOp').bulkPut([
      { opId: 'o1', status: 'pending', retries: 3, authoredAt: 100 },
      { opId: 'o2', status: 'error', retries: 7 },
    ]);
    await db.table('formDefinitions').put({ formId: 'f1', cachedAt: 999 });
    db.close();

    // Reopen at v7 wiring the real migration as the upgrade.
    const db7 = new Dexie('migrate-test-v6v7');
    db7.version(6).stores({ syncOp: 'opId, status', formDefinitions: 'formId', deviceMeta: 'deviceId' });
    db7.version(7)
      .stores({ syncOp: 'opId, status', formDefinitions: 'formId', deviceMeta: 'deviceId' })
      .upgrade(migrateV6ToV7);
    await db7.open();

    const o1 = await db7.table('syncOp').get('o1');
    expect(o1.attempts).toBe(3);
    expect(o1.retries).toBeUndefined();
    expect(Array.isArray(o1.attemptHistory)).toBe(true);
    expect(o1.enqueuedFrom).toBe('ui');

    const o2 = await db7.table('syncOp').get('o2');
    expect(o2.attempts).toBe(7);
    expect(o2.status).toBe('dead'); // exhausted error flipped to dead

    expect((await db7.table('formDefinitions').get('f1')).cachedAt).toBe(0);
    expect(await db7.table('deviceMeta').toCollection().count()).toBe(1);

    db7.close();
    await new Promise<void>((r) => {
      const req = indexedDB.deleteDatabase('migrate-test-v6v7');
      req.onsuccess = (): void => r();
      req.onerror = (): void => r();
      req.onblocked = (): void => r();
    });
  });
});
