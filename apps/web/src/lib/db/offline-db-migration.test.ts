// SYN-001 — v6 → v7 Dexie upgrade.
//
// Seeds a v6-shaped database with `fake-indexeddb`, then opens the real v7
// `Ga10OfflineDb` so Dexie runs `migrateV6ToV7`, and asserts the conversions:
//   - retries:int → attempts:number + attemptHistory:[]
//   - formDefinitions.cachedAt forced to 0 (re-pull)
//   - error op with retries>=5 → status='dead' (still in syncOp)
//   - deviceMeta seeded (UUIDv4 from / into localStorage)
import 'fake-indexeddb/auto';
import { IDBKeyRange, indexedDB } from 'fake-indexeddb';
import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const DB_NAME = 'ga10-offline';

// A minimal localStorage shim for the migration's deviceMeta seeding step.
function installLocalStorage(): Map<string, string> {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
  });
  return store;
}

/** Open a v6-shaped database directly and seed it, then close. */
async function seedV6Database(): Promise<void> {
  const db = new Dexie(DB_NAME, { indexedDB, IDBKeyRange });
  db.version(1).stores({ ops: '++id, status, createdAt' });
  db.version(2).stores({
    ops: null,
    syncOp: 'opId, entityType, status, authoredAt',
    syncOpDone: 'opId, entityType, authoredAt',
    syncSnapshot: '[entityType+entityId], entityType, version, lastSyncedAt',
    syncCursor: 'entityType',
    syncConflict: 'id, entityType, entityId, resolvedAt, detectedAt',
  });
  db.version(3).stores({ formDraft: 'formKey, savedAt' });
  db.version(4).stores({ formDefinitions: 'formId, cachedAt' });
  db.version(5).stores({ libraryOffline: 'id, type, pinnedAt' });
  db.version(6).stores({
    profileConfigs: 'id, formDefinitionId, [scopeType+scopeId], cachedAt',
  });
  await db.open();

  await db.table('syncOp').bulkPut([
    {
      opId: 'op-pending',
      entityType: 'beneficiary',
      entityId: 'b1',
      kind: 'update',
      fields: { firstName: 'Ana' },
      baseVersion: 1,
      authoredAt: 1_700_000_000_000,
      deviceId: 'd1',
      status: 'pending',
      retries: 2,
    },
    {
      opId: 'op-exhausted',
      entityType: 'beneficiary',
      entityId: 'b2',
      kind: 'update',
      fields: { lastName: 'Diaz' },
      baseVersion: 1,
      authoredAt: 1_700_000_000_001,
      deviceId: 'd1',
      status: 'error',
      retries: 5,
    },
  ]);
  await db.table('formDefinitions').bulkPut([
    { formId: 'f1', definition: { formId: 'f1' }, cachedAt: 1_699_000_000_000 },
    { formId: 'f2', definition: { formId: 'f2' }, cachedAt: 1_699_000_000_001 },
  ]);
  db.close();
}

describe('migrateV6ToV7 (SYN-001)', () => {
  beforeEach(async () => {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase(DB_NAME);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    });
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('converts retries→attempts, drops retries, and seeds nextAttemptAt/createdAt', async () => {
    installLocalStorage();
    await seedV6Database();
    const { getOfflineDb } = await import('./offline-db');
    const db = getOfflineDb();
    await db.open();

    const pending = await db.syncOp.get('op-pending');
    expect(pending).toBeDefined();
    const row = pending as unknown as Record<string, unknown>;
    expect(row.attempts).toBe(2);
    expect(row.attemptHistory).toEqual([]);
    expect(row.nextAttemptAt).toBe(0);
    expect(row.createdAt).toBe(1_700_000_000_000);
    expect('retries' in row).toBe(false);
    db.close();
  });

  it('marks an exhausted error op (retries>=5) as dead, still in syncOp', async () => {
    installLocalStorage();
    await seedV6Database();
    const { getOfflineDb } = await import('./offline-db');
    const db = getOfflineDb();
    await db.open();

    const exhausted = (await db.syncOp.get('op-exhausted')) as unknown as Record<string, unknown>;
    expect(exhausted.status).toBe('dead');
    // Soft conversion: it lives in syncOp, NOT syncOpDead (engine moves it later).
    const dead = await db.syncOpDead.get('op-exhausted');
    expect(dead).toBeUndefined();
    db.close();
  });

  it('forces all formDefinitions.cachedAt to 0 (re-pull)', async () => {
    installLocalStorage();
    await seedV6Database();
    const { getOfflineDb } = await import('./offline-db');
    const db = getOfflineDb();
    await db.open();

    const defs = await db.formDefinitions.toArray();
    expect(defs.length).toBe(2);
    expect(defs.every((d) => d.cachedAt === 0)).toBe(true);
    db.close();
  });

  it('seeds deviceMeta, creating + persisting a device id when missing', async () => {
    const store = installLocalStorage();
    await seedV6Database();
    const { getOfflineDb } = await import('./offline-db');
    const db = getOfflineDb();
    await db.open();

    const metas = await db.deviceMeta.toArray();
    expect(metas.length).toBe(1);
    const deviceId = metas[0]?.deviceId;
    expect(typeof deviceId).toBe('string');
    expect((deviceId ?? '').length).toBeGreaterThan(0);
    // Persisted to localStorage for reuse across sessions.
    expect(store.get('ga10_device_id')).toBe(deviceId);
    expect(metas[0]?.isPrimary).toBe(true);
    db.close();
  });

  it('reuses an existing localStorage device id', async () => {
    const store = installLocalStorage();
    store.set('ga10_device_id', 'pre-existing-device');
    await seedV6Database();
    const { getOfflineDb } = await import('./offline-db');
    const db = getOfflineDb();
    await db.open();

    const metas = await db.deviceMeta.toArray();
    expect(metas[0]?.deviceId).toBe('pre-existing-device');
    db.close();
  });
});
