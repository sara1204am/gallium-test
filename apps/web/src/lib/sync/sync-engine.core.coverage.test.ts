// sync-engine.core coverage — the engine paths the main spec leaves uncovered:
//   - queueOp delete-kind soft-deletes the snapshot,
//   - handleOutcome: dropped / conflict / server-error (retryable + fatal),
//   - pullEntity: upserts pulled rows, applies tombstones, advances the cursor
//     across pages (hasMore pagination),
//   - start()/stop() timer lifecycle, subscribeEvents() unsub.
import 'fake-indexeddb/auto';
import { indexedDB } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeviceMeta } from '@ga10/shared';
import {
  type SyncEngineOptions,
  type SyncEvent,
  type Transport,
  SyncEngineCore,
} from './sync-engine.core';

const DB_NAME = 'ga10-offline';
const DEVICE: DeviceMeta = { deviceId: 'dev-1', userAgent: 'test', appVersion: '0.0.0' };

function makeEngine(over: Partial<SyncEngineOptions> = {}): { engine: SyncEngineCore; events: SyncEvent[] } {
  const events: SyncEvent[] = [];
  const engine = new SyncEngineCore({
    transport: { post: async () => ({ status: 200, body: { outcomes: [] } }), get: async () => ({ status: 200, body: {} }) },
    pushPath: '/api/sync/push/v2',
    pullPath: '/api/sync/pull/v2',
    pullIntervalMs: 60_000,
    pushIntervalMs: 30_000,
    maxAttempts: 5,
    deviceId: 'dev-1',
    entityTypes: ['beneficiary'],
    isPrimary: () => true,
    isOnline: () => true,
    deviceMeta: DEVICE,
    onEvent: (e) => events.push(e),
    ...over,
  });
  return { engine, events };
}

async function resetDb(): Promise<void> {
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = (): void => resolve();
    req.onerror = (): void => resolve();
    req.onblocked = (): void => resolve();
  });
  vi.resetModules();
}

beforeEach(resetDb);
afterEach(() => vi.unstubAllGlobals());

describe('queueOp — delete', () => {
  it('soft-deletes an existing snapshot', async () => {
    const { upsertSnapshotV2, getSnapshotV2 } = await import('@/lib/db/offline-db');
    await upsertSnapshotV2({ entityType: 'beneficiary', entityId: 'b1', version: 2, lastSyncedAt: 1, data: { a: 1 } });

    const { engine } = makeEngine({ isOnline: () => false }); // suppress flush
    await engine.queueOp({ entityType: 'beneficiary', entityId: 'b1', kind: 'delete', fields: {}, baseVersion: 2 });

    expect((await getSnapshotV2('beneficiary', 'b1'))?.softDeleted).toBe(true);
  });
});

async function seedReadyOp(opId: string): Promise<void> {
  const { enqueueSyncOpV2 } = await import('@/lib/db/offline-db');
  await enqueueSyncOpV2({
    opId,
    entityType: 'beneficiary',
    entityId: 'b1',
    kind: 'update',
    fields: { firstName: 'X' },
    baseVersion: 1,
    authoredAt: Date.now(),
    deviceId: 'dev-1',
    status: 'pending',
    attempts: 0,
    attemptHistory: [],
    nextAttemptAt: 0,
    createdAt: Date.now(),
    enqueuedFrom: 'ui',
  });
}

function pushTransport(outcome: (opId: string) => unknown): Transport {
  return {
    post: async (_p, body) => {
      const ops = (body as { ops: Array<{ opId: string }> }).ops;
      return { status: 200, body: { outcomes: ops.map((o) => outcome(o.opId)), serverTime: Date.now(), syncVersion: 2 } };
    },
    get: async () => ({ status: 200, body: { pages: [], serverTime: 1, syncVersion: 2 } }),
  };
}

describe('flush — handleOutcome branches', () => {
  it('dropped: moves the op to done and emits op_dropped', async () => {
    await seedReadyOp('op-drop');
    const { engine, events } = makeEngine({
      transport: pushTransport((opId) => ({ opId, result: 'dropped', reason: 'already_applied', entityId: 'b1' })),
    });
    await engine.flush();
    const { getOfflineDb } = await import('@/lib/db/offline-db');
    expect(await getOfflineDb().syncOpDone.get('op-drop')).toBeDefined();
    expect(events.some((e) => e.type === 'op_dropped' && e.opId === 'op-drop')).toBe(true);
  });

  it('conflict: flags the op + persists a conflict row per field', async () => {
    await seedReadyOp('op-conf');
    const { engine, events } = makeEngine({
      transport: pushTransport((opId) => ({
        opId,
        result: 'conflict',
        entityId: 'b1',
        baseVersion: 1,
        currentVersion: 3,
        conflicts: [{ field: 'firstName', baseValue: 'a', currentValue: 'b', proposedValue: 'c' }],
      })),
    });
    await engine.flush();
    const { getOfflineDb } = await import('@/lib/db/offline-db');
    const db = getOfflineDb();
    expect(((await db.syncOp.get('op-conf')) as unknown as { status: string }).status).toBe('conflict');
    expect(await db.syncConflict.get('op-conf-firstName')).toBeDefined();
    expect(events.some((e) => e.type === 'op_conflict')).toBe(true);
  });

  it('server error (retryable): backs the op off with op_error', async () => {
    await seedReadyOp('op-err');
    const { engine, events } = makeEngine({
      transport: pushTransport((opId) => ({ opId, result: 'error', message: 'boom', retryable: true, entityId: 'b1', code: 'internal' })),
    });
    await engine.flush();
    const { getOfflineDb } = await import('@/lib/db/offline-db');
    const op = (await getOfflineDb().syncOp.get('op-err')) as unknown as { status: string; attempts: number };
    expect(op.status).toBe('error');
    expect(op.attempts).toBe(1);
    expect(events.some((e) => e.type === 'op_error')).toBe(true);
  });

  it('server error (non-retryable): dead-letters immediately', async () => {
    await seedReadyOp('op-fatal');
    const { engine, events } = makeEngine({
      transport: pushTransport((opId) => ({ opId, result: 'error', message: 'nope', retryable: false, entityId: 'b1' })),
    });
    await engine.flush();
    const { getOfflineDb } = await import('@/lib/db/offline-db');
    const db = getOfflineDb();
    expect(await db.syncOp.get('op-fatal')).toBeUndefined();
    expect(await db.syncOpDead.get('op-fatal')).toBeDefined();
    expect(events.some((e) => e.type === 'op_dead')).toBe(true);
  });
});

describe('pullEntity', () => {
  it('upserts pulled rows, applies tombstones, and paginates via cursor', async () => {
    const { upsertSnapshotV2, getSnapshotV2, getPullCursorV2 } = await import('@/lib/db/offline-db');
    // Seed a row that the tombstone in page 2 will soft-delete.
    await upsertSnapshotV2({ entityType: 'beneficiary', entityId: 'gone', version: 1, lastSyncedAt: 1, data: {} });

    let page = 0;
    const transport: Transport = {
      post: async () => ({ status: 200, body: { outcomes: [] } }),
      get: async () => {
        page++;
        if (page === 1) {
          return {
            status: 200,
            body: {
              serverTime: 1,
              syncVersion: 2,
              pages: [
                {
                  entityType: 'beneficiary',
                  items: [{ id: 'b1', version: 5, lastSyncedAt: '2026-01-01T00:00:00.000Z', data: { firstName: 'Ana' } }],
                  cursor: '2026-01-01T00:00:00.000Z',
                  hasMore: true,
                },
              ],
            },
          };
        }
        return {
          status: 200,
          body: {
            serverTime: 1,
            syncVersion: 2,
            pages: [
              {
                entityType: 'beneficiary',
                items: [],
                cursor: '2026-02-01T00:00:00.000Z',
                hasMore: false,
                tombstones: [{ entityId: 'gone', deletedAt: '2026-02-01T00:00:00.000Z' }],
              },
            ],
          },
        };
      },
    };

    const { engine, events } = makeEngine({ transport });
    await engine.pullAll();

    expect(page).toBe(2); // followed hasMore into a 2nd page
    expect((await getSnapshotV2('beneficiary', 'b1'))?.version).toBe(5);
    expect((await getSnapshotV2('beneficiary', 'gone'))?.softDeleted).toBe(true);
    expect(await getPullCursorV2('beneficiary')).toBe('2026-02-01T00:00:00.000Z');
    expect(events.some((e) => e.type === 'pull_completed')).toBe(true);
  });

  it('does nothing when offline', async () => {
    let getCalls = 0;
    const transport: Transport = {
      post: async () => ({ status: 200, body: { outcomes: [] } }),
      get: async () => {
        getCalls++;
        return { status: 200, body: { pages: [], serverTime: 1, syncVersion: 2 } };
      },
    };
    const { engine } = makeEngine({ transport, isOnline: () => false });
    await engine.pullAll();
    expect(getCalls).toBe(0);
  });
});

describe('lifecycle', () => {
  it('start() schedules timers and stop() clears them (no double-start)', async () => {
    vi.useFakeTimers();
    try {
      const setSpy = vi.spyOn(globalThis, 'setInterval');
      const clearSpy = vi.spyOn(globalThis, 'clearInterval');
      const { engine } = makeEngine({ isOnline: () => false });
      engine.start();
      engine.start(); // guarded — must not add more timers
      expect(setSpy).toHaveBeenCalledTimes(2); // flush + pull, once
      engine.stop();
      expect(clearSpy).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('subscribeEvents adds a listener and returns a working unsub', async () => {
    const { engine } = makeEngine({ isOnline: () => false });
    const extra: SyncEvent[] = [];
    const unsub = engine.subscribeEvents((e) => extra.push(e));
    await engine.queueOp({ entityType: 'beneficiary', entityId: 'b1', kind: 'update', fields: { a: 1 }, baseVersion: 1 });
    expect(extra.some((e) => e.type === 'op_enqueued')).toBe(true);

    const countAfterFirst = extra.length;
    unsub();
    await engine.queueOp({ entityType: 'beneficiary', entityId: 'b2', kind: 'update', fields: { a: 2 }, baseVersion: 1 });
    expect(extra.length).toBe(countAfterFirst); // no new events after unsub
  });
});
