// @vitest-environment jsdom
//
// device-db — getDeviceMeta (lazy seed + idempotent refresh) and wipeAll
// (clears offline state, preserves the device row). jsdom supplies
// navigator + localStorage; fake-indexeddb (vitest.setup) backs Dexie. Fresh DB
// per spec via vi.resetModules() + deleteDatabase.
import { beforeEach, describe, expect, it, vi } from 'vitest';

async function load(): Promise<{
  deviceDb: typeof import('./device-db');
  offlineDb: typeof import('./offline-db');
}> {
  vi.resetModules();
  const offlineDb = await import('./offline-db');
  const deviceDb = await import('./device-db');
  return { deviceDb, offlineDb };
}

function resetDb(): Promise<void> {
  localStorage.clear();
  const req = indexedDB.deleteDatabase('ga10-offline');
  return new Promise<void>((resolve) => {
    req.onsuccess = (): void => resolve();
    req.onerror = (): void => resolve();
    req.onblocked = (): void => resolve();
  });
}

beforeEach(resetDb);

describe('getDeviceMeta', () => {
  it('seeds a device row on first call and persists the deviceId', async () => {
    const { deviceDb } = await load();
    const meta = await deviceDb.getDeviceMeta();
    expect(meta.deviceId).toMatch(/[0-9a-f-]{36}/);
    expect(meta.isPrimary).toBe(true);
    expect(localStorage.getItem('ga10_device_id')).toBe(meta.deviceId);
  });

  it('is idempotent — second call returns the same deviceId and refreshes lastSeenAt', async () => {
    const { deviceDb, offlineDb } = await load();
    const first = await deviceDb.getDeviceMeta();
    await new Promise((r) => setTimeout(r, 2));
    const second = await deviceDb.getDeviceMeta();
    expect(second.deviceId).toBe(first.deviceId);
    expect(second.lastSeenAt).toBeGreaterThanOrEqual(first.lastSeenAt);
    // Only one device row exists.
    expect(await offlineDb.getOfflineDb().deviceMeta.count()).toBe(1);
  });

  it('reuses a deviceId already in localStorage', async () => {
    localStorage.setItem('ga10_device_id', 'fixed-device-id');
    const { deviceDb } = await load();
    const meta = await deviceDb.getDeviceMeta();
    expect(meta.deviceId).toBe('fixed-device-id');
  });
});

describe('wipeAll', () => {
  it('clears offline state but keeps the device row', async () => {
    const { deviceDb, offlineDb } = await load();
    await deviceDb.getDeviceMeta(); // seed device row
    const db = offlineDb.getOfflineDb();

    await offlineDb.enqueueSyncOpV2({
      opId: 'op-1',
      entityType: 'beneficiary',
      entityId: 'b1',
      kind: 'update',
      fields: { a: 1 },
      baseVersion: 1,
      authoredAt: Date.now(),
      deviceId: 'd',
      status: 'pending',
      attempts: 0,
      attemptHistory: [],
      nextAttemptAt: 0,
      createdAt: Date.now(),
      enqueuedFrom: 'ui',
    });
    await offlineDb.saveFormDraft('k', { a: 1 });
    expect(await db.syncOp.count()).toBe(1);

    await deviceDb.wipeAll();

    expect(await db.syncOp.count()).toBe(0);
    expect(await db.formDraft.count()).toBe(0);
    // Device row survives so the deviceId stays stable across the wipe.
    expect(await db.deviceMeta.count()).toBe(1);
  });
});
