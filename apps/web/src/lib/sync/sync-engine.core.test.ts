// SYN-003 — SyncEngineCore + backoff unit tests.
//
// Exercises the React-free engine body against `fake-indexeddb` (real Dexie
// reads/writes) and a mock `Transport`. Covers the four acceptance criteria:
//   1. queueOp writes to Dexie and returns a UUIDv7 opId.
//   2. an op at maxAttempts-1 that gets a 500 moves to syncOpDead + op_dead.
//   3. flush returns immediately (no transport call) when every pending op is
//      parked by backoff (nextAttemptAt in the future).
//   4. computeBackoff(1..6) ≈ 1s,5s,30s,2m,10m,1h within ±20% jitter.
import 'fake-indexeddb/auto';
import { indexedDB } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeviceMeta } from '@ga10/shared';
import { computeBackoff, JITTER_RATIO } from './backoff';
import {
  type SyncEngineOptions,
  type SyncEvent,
  type Transport,
  type TransportResponse,
  SyncEngineCore,
  stripLocalFields,
} from './sync-engine.core';

const DB_NAME = 'ga10-offline';

const DEVICE: DeviceMeta = {
  deviceId: 'dev-1',
  userAgent: 'test',
  appVersion: '0.0.0',
};

function makeTransport(handler: Transport['post']): { transport: Transport; postCalls: number; getCalls: number } {
  const state = { postCalls: 0, getCalls: 0 };
  const transport: Transport = {
    post: async (path, body, headers) => {
      state.postCalls++;
      return handler(path, body, headers);
    },
    get: async () => {
      state.getCalls++;
      return { status: 200, body: { pages: [], serverTime: Date.now(), syncVersion: 2 } } satisfies TransportResponse;
    },
  };
  return {
    transport,
    get postCalls() {
      return state.postCalls;
    },
    get getCalls() {
      return state.getCalls;
    },
  };
}

function makeEngine(over: Partial<SyncEngineOptions> = {}): {
  engine: SyncEngineCore;
  events: SyncEvent[];
} {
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
    req.onsuccess = () => resolve();
    req.onerror = () => resolve();
    req.onblocked = () => resolve();
  });
  vi.resetModules();
}

describe('computeBackoff (SYN-003)', () => {
  it('produces ~1s, 5s, 30s, 2m, 10m, 1h within ±20% jitter', () => {
    const expected = [1_000, 5_000, 30_000, 120_000, 600_000, 3_600_000];
    for (let attempt = 1; attempt <= 6; attempt++) {
      const base = expected[attempt - 1] as number;
      // Force the jitter extremes via the injected rng.
      const low = computeBackoff(attempt, () => 0); // factor = 1 - JITTER_RATIO
      const high = computeBackoff(attempt, () => 1); // factor = 1 + JITTER_RATIO
      const mid = computeBackoff(attempt, () => 0.5); // factor = 1
      expect(mid).toBe(base);
      expect(low).toBeGreaterThanOrEqual(Math.round(base * (1 - JITTER_RATIO)) - 1);
      expect(high).toBeLessThanOrEqual(Math.round(base * (1 + JITTER_RATIO)));
    }
  });

  it('caps the 1h ceiling even for high attempt numbers', () => {
    expect(computeBackoff(99, () => 1)).toBe(3_600_000);
  });
});

describe('stripLocalFields', () => {
  it('drops local lifecycle fields, keeping the wire shape', () => {
    const wire = stripLocalFields({
      opId: 'o1',
      entityType: 'beneficiary',
      entityId: 'b1',
      kind: 'update',
      fields: { firstName: 'Ana' },
      baseVersion: 1,
      authoredAt: 123,
      deviceId: 'dev-1',
      status: 'pending',
      attempts: 2,
      attemptHistory: [{ at: 1, error: 'x' }],
      nextAttemptAt: 0,
      createdAt: 1,
      enqueuedFrom: 'ui',
    });
    expect(wire).not.toHaveProperty('status');
    expect(wire).not.toHaveProperty('attempts');
    expect(wire).not.toHaveProperty('attemptHistory');
    expect(wire.fields).toEqual({ firstName: 'Ana' });
  });
});

describe('SyncEngineCore.queueOp (SYN-003)', () => {
  beforeEach(resetDb);
  afterEach(() => vi.unstubAllGlobals());

  it('writes the op to Dexie and returns a UUIDv7 opId', async () => {
    const { engine } = makeEngine({ isOnline: () => false }); // suppress auto-flush
    const opId = await engine.queueOp({
      entityType: 'beneficiary',
      entityId: 'b1',
      kind: 'update',
      fields: { firstName: 'Ana' },
      baseVersion: 1,
    });
    expect(opId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);

    const { getOfflineDb } = await import('@/lib/db/offline-db');
    const stored = await getOfflineDb().syncOp.get(opId);
    expect(stored).toBeDefined();
    expect((stored as unknown as Record<string, unknown>).entityId).toBe('b1');
    expect((stored as unknown as Record<string, unknown>).attempts).toBe(0);
  });

  it('writes an optimistic snapshot so the offline UI updates immediately', async () => {
    const { engine } = makeEngine({ isOnline: () => false });
    await engine.queueOp({
      entityType: 'beneficiary',
      entityId: 'b2',
      kind: 'update',
      fields: { firstName: 'Luis' },
      baseVersion: 3,
    });
    const { getSnapshotV2 } = await import('@/lib/db/offline-db');
    const snap = await getSnapshotV2('beneficiary', 'b2');
    expect(snap?.data.firstName).toBe('Luis');
  });
});

describe('SyncEngineCore.flush — dead-lettering (SYN-003)', () => {
  beforeEach(resetDb);

  it('moves an op at maxAttempts-1 to syncOpDead and emits op_dead on a 500', async () => {
    const t = makeTransport(async () => ({ status: 500, body: {} }));
    const { engine, events } = makeEngine({ transport: t.transport, maxAttempts: 5, isOnline: () => true });

    const { getOfflineDb, enqueueSyncOpV2 } = await import('@/lib/db/offline-db');
    // Seed an op already at attempts:4 — the next failed flush makes it 5 → dead.
    await enqueueSyncOpV2({
      opId: 'op-deadly',
      entityType: 'beneficiary',
      entityId: 'b9',
      kind: 'update',
      fields: { firstName: 'X' },
      baseVersion: 1,
      authoredAt: Date.now(),
      deviceId: 'dev-1',
      status: 'error',
      attempts: 4,
      attemptHistory: [],
      nextAttemptAt: 0,
      createdAt: Date.now(),
      enqueuedFrom: 'ui',
    });

    await engine.flush();

    const db = getOfflineDb();
    expect(await db.syncOp.get('op-deadly')).toBeUndefined();
    const dead = await db.syncOpDead.get('op-deadly');
    expect(dead).toBeDefined();
    expect((dead as unknown as Record<string, unknown>).status).toBe('dead');
    expect(events.some((e) => e.type === 'op_dead' && e.opId === 'op-deadly')).toBe(true);
  });

  it('marks a retryable failure with backoff when below maxAttempts', async () => {
    const t = makeTransport(async () => ({ status: 500, body: {} }));
    const { engine, events } = makeEngine({ transport: t.transport, maxAttempts: 5, isOnline: () => true });

    const { getOfflineDb, enqueueSyncOpV2 } = await import('@/lib/db/offline-db');
    await enqueueSyncOpV2({
      opId: 'op-retry',
      entityType: 'beneficiary',
      entityId: 'b1',
      kind: 'update',
      fields: { firstName: 'Y' },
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

    const before = Date.now();
    await engine.flush();

    const op = (await getOfflineDb().syncOp.get('op-retry')) as unknown as Record<string, unknown>;
    expect(op.status).toBe('error');
    expect(op.attempts).toBe(1);
    expect(op.nextAttemptAt as number).toBeGreaterThan(before);
    expect(events.some((e) => e.type === 'op_error')).toBe(true);
  });
});

describe('SyncEngineCore.flush — backoff gating (SYN-003)', () => {
  beforeEach(resetDb);

  it('returns immediately without calling the transport when all ops are parked', async () => {
    const t = makeTransport(async () => ({ status: 200, body: { outcomes: [] } }));
    const { engine } = makeEngine({ transport: t.transport, isOnline: () => true });

    const { enqueueSyncOpV2 } = await import('@/lib/db/offline-db');
    await enqueueSyncOpV2({
      opId: 'op-parked',
      entityType: 'beneficiary',
      entityId: 'b1',
      kind: 'update',
      fields: { firstName: 'Z' },
      baseVersion: 1,
      authoredAt: Date.now(),
      deviceId: 'dev-1',
      status: 'error',
      attempts: 2,
      attemptHistory: [],
      nextAttemptAt: Date.now() + 60_000, // parked 1 minute in the future
      createdAt: Date.now(),
      enqueuedFrom: 'retry',
    });

    await engine.flush();
    expect(t.postCalls).toBe(0);
  });

  it('does not call the transport when offline', async () => {
    const t = makeTransport(async () => ({ status: 200, body: { outcomes: [] } }));
    const { engine } = makeEngine({ transport: t.transport, isOnline: () => false });

    const { enqueueSyncOpV2 } = await import('@/lib/db/offline-db');
    await enqueueSyncOpV2({
      opId: 'op-offline',
      entityType: 'beneficiary',
      entityId: 'b1',
      kind: 'update',
      fields: { firstName: 'Q' },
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

    await engine.flush();
    expect(t.postCalls).toBe(0);
  });
});

describe('SyncEngineCore — syncRequired / resync (stale-data forced re-sync)', () => {
  beforeEach(resetDb);

  function emptyPage() {
    return { entityType: 'beneficiary', items: [], cursor: null, hasMore: false };
  }

  it('emits sync_required when a pull response carries syncRequired:true', async () => {
    const transport: Transport = {
      post: async () => ({ status: 200, body: { outcomes: [] } }),
      get: async () => ({
        status: 200,
        body: { pages: [emptyPage()], serverTime: 1, syncVersion: 2, syncRequired: true },
      }),
    };
    const { engine, events } = makeEngine({ transport, isOnline: () => true });

    await engine.pullAll();

    expect(events.some((e) => e.type === 'sync_required')).toBe(true);
  });

  it('does NOT emit sync_required when the flag is absent', async () => {
    const transport: Transport = {
      post: async () => ({ status: 200, body: { outcomes: [] } }),
      get: async () => ({
        status: 200,
        body: { pages: [emptyPage()], serverTime: 1, syncVersion: 2 },
      }),
    };
    const { engine, events } = makeEngine({ transport, isOnline: () => true });

    await engine.pullAll();

    expect(events.some((e) => e.type === 'sync_required')).toBe(false);
  });

  it('resync() resets every cursor to null then re-pulls from scratch', async () => {
    let getCalls = 0;
    const transport: Transport = {
      post: async () => ({ status: 200, body: { outcomes: [] } }),
      get: async () => {
        getCalls++;
        return { status: 200, body: { pages: [emptyPage()], serverTime: 1, syncVersion: 2 } };
      },
    };
    const { engine } = makeEngine({ transport, isOnline: () => true });

    const { getPullCursorV2, setPullCursorV2 } = await import('@/lib/db/offline-db');
    // Seed a stale cursor so we can prove resync clears it.
    await setPullCursorV2('beneficiary', '2020-01-01T00:00:00.000Z');
    expect(await getPullCursorV2('beneficiary')).toBe('2020-01-01T00:00:00.000Z');

    await engine.resync();

    expect(getCalls).toBeGreaterThan(0); // a fresh pull happened
    expect(await getPullCursorV2('beneficiary')).toBeNull(); // cursor was reset
  });
});

describe('SyncEngineCore.flush — applied outcome (SYN-003)', () => {
  beforeEach(resetDb);

  it('moves an applied op to syncOpDone and refreshes the snapshot version', async () => {
    const t = makeTransport(async (_p, body) => {
      const ops = (body as { ops: Array<{ opId: string; entityId: string }> }).ops;
      return {
        status: 200,
        body: {
          outcomes: ops.map((o) => ({
            opId: o.opId,
            result: 'applied' as const,
            version: 7,
            entityId: o.entityId,
          })),
          serverTime: Date.now(),
          syncVersion: 2,
        },
      };
    });
    const { engine, events } = makeEngine({ transport: t.transport, isOnline: () => true });

    await engine.queueOp({
      entityType: 'beneficiary',
      entityId: 'b1',
      kind: 'update',
      fields: { firstName: 'Ana' },
      baseVersion: 1,
    });

    const { getOfflineDb, getSnapshotV2 } = await import('@/lib/db/offline-db');
    const db = getOfflineDb();
    // queueOp auto-flushes (primary + online); wait a microtask for it to settle.
    await new Promise((r) => setTimeout(r, 0));

    expect(await db.syncOp.count()).toBe(0);
    expect(await db.syncOpDone.count()).toBe(1);
    const snap = await getSnapshotV2('beneficiary', 'b1');
    expect(snap?.version).toBe(7);
    expect(events.some((e) => e.type === 'op_applied')).toBe(true);
  });
});
