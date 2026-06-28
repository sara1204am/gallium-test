// @vitest-environment jsdom
//
// SyncEngine v3 (`sync-engine.ts`) unit tests.
//
// Every I/O boundary is mocked: Dexie access (`@/lib/db/offline-db`), the
// entity registry (`./sync-registry`), the id stamps (`./uuidv7`) and the
// network (`fetch`). The engine's own queue/flush/pull/outcome logic is what
// is under test — no IndexedDB, no real network, fully deterministic.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import * as db from '@/lib/db/offline-db';

vi.mock('@/lib/db/offline-db', () => ({
  countPendingSyncOps: vi.fn().mockResolvedValue(0),
  enqueueSyncOp: vi.fn().mockResolvedValue(undefined),
  getPullCursor: vi.fn().mockResolvedValue(null),
  getSnapshot: vi.fn().mockResolvedValue(undefined),
  listPendingSyncOps: vi.fn().mockResolvedValue([]),
  markSyncOpConflict: vi.fn().mockResolvedValue(undefined),
  markSyncOpDone: vi.fn().mockResolvedValue(undefined),
  markSyncOpError: vi.fn().mockResolvedValue(undefined),
  putFormDefinitions: vi.fn().mockResolvedValue(undefined),
  setPullCursor: vi.fn().mockResolvedValue(undefined),
  upsertConflict: vi.fn().mockResolvedValue(undefined),
  upsertSnapshot: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('./sync-registry', () => ({
  // Only `beneficiary` is registered so pullAll iterates exactly one entity.
  SYNC_REGISTRY: { beneficiary: { fields: ['firstName', 'lastName'] } },
  // Filter is identity-ish: keep firstName/lastName only.
  filterToSyncFields: (_type: string, fields: Record<string, unknown>) => {
    const out: Record<string, unknown> = {};
    for (const k of ['firstName', 'lastName']) {
      if (k in fields) out[k] = fields[k];
    }
    return out;
  },
}));

vi.mock('./uuidv7', () => ({
  uuidv7: vi.fn(() => 'op-uuid-1'),
  getDeviceId: vi.fn(() => 'dev-1'),
}));

import { syncEngine } from './sync-engine';

function setOnline(online: boolean): void {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: online });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(db.countPendingSyncOps).mockResolvedValue(0);
  vi.mocked(db.listPendingSyncOps).mockResolvedValue([]);
  vi.mocked(db.getPullCursor).mockResolvedValue(null);
  vi.mocked(db.getSnapshot).mockResolvedValue(undefined as never);
  setOnline(true);
  document.cookie = 'ga10_csrf=tok123';
});

afterEach(() => {
  vi.unstubAllGlobals();
  syncEngine.stop();
});

// ── queueOp ───────────────────────────────────────────────────────────────────
describe('syncEngine.queueOp', () => {
  it('enqueues a stamped op, writes an optimistic snapshot, and returns the opId', async () => {
    setOnline(false); // suppress the auto-flush so we test queue in isolation
    const opId = await syncEngine.queueOp({
      entityType: 'beneficiary',
      entityId: 'b1',
      kind: 'update',
      fields: { firstName: 'Ana', serverOnly: 'x' },
      baseVersion: 2,
    });
    expect(opId).toBe('op-uuid-1');
    expect(db.enqueueSyncOp).toHaveBeenCalledWith(
      expect.objectContaining({
        opId: 'op-uuid-1',
        entityType: 'beneficiary',
        entityId: 'b1',
        deviceId: 'dev-1',
        status: 'pending',
        retries: 0,
        fields: { firstName: 'Ana' }, // serverOnly filtered out
      }),
    );
    expect(db.upsertSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: 'beneficiary',
        entityId: 'b1',
        version: 2, // no current snapshot → baseVersion
        data: { firstName: 'Ana' },
      }),
    );
  });

  it('merges new fields over an existing snapshot', async () => {
    setOnline(false);
    vi.mocked(db.getSnapshot).mockResolvedValue({
      entityType: 'beneficiary',
      entityId: 'b1',
      version: 5,
      lastSyncedAt: 111,
      data: { firstName: 'Old', lastName: 'Keep' },
    } as never);
    await syncEngine.queueOp({
      entityType: 'beneficiary',
      entityId: 'b1',
      kind: 'update',
      fields: { firstName: 'New' },
      baseVersion: null,
    });
    expect(db.upsertSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({
        version: 5,
        lastSyncedAt: 111,
        data: { firstName: 'New', lastName: 'Keep' },
      }),
    );
  });

  it('a delete op soft-deletes the existing snapshot', async () => {
    setOnline(false);
    vi.mocked(db.getSnapshot).mockResolvedValue({
      entityType: 'beneficiary',
      entityId: 'b1',
      version: 3,
      lastSyncedAt: 1,
      data: { firstName: 'Ana' },
    } as never);
    await syncEngine.queueOp({
      entityType: 'beneficiary',
      entityId: 'b1',
      kind: 'delete',
      fields: {},
      baseVersion: 3,
    });
    expect(db.upsertSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({ data: { firstName: 'Ana', softDelete: true } }),
    );
  });

  it('a delete op with no existing snapshot writes nothing optimistic', async () => {
    setOnline(false);
    vi.mocked(db.getSnapshot).mockResolvedValue(undefined as never);
    await syncEngine.queueOp({
      entityType: 'beneficiary',
      entityId: 'gone',
      kind: 'delete',
      fields: {},
      baseVersion: null,
    });
    expect(db.upsertSnapshot).not.toHaveBeenCalled();
  });

  it('triggers a flush when online', async () => {
    setOnline(true);
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ outcomes: [] }) });
    vi.stubGlobal('fetch', fetchMock);
    // one pending op so flush actually posts
    vi.mocked(db.listPendingSyncOps).mockResolvedValue([
      {
        opId: 'op-uuid-1', entityType: 'beneficiary', entityId: 'b1', kind: 'update',
        fields: { firstName: 'Ana' }, baseVersion: null, authoredAt: 1, deviceId: 'dev-1',
        status: 'pending', retries: 0,
      } as never,
    ]);
    await syncEngine.queueOp({
      entityType: 'beneficiary', entityId: 'b1', kind: 'update',
      fields: { firstName: 'Ana' }, baseVersion: null,
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(fetchMock).toHaveBeenCalledWith('/api/sync/push', expect.anything());
  });
});

// ── flush ─────────────────────────────────────────────────────────────────────
describe('syncEngine.flush', () => {
  const pendingOp = {
    opId: 'op-1', entityType: 'beneficiary' as const, entityId: 'b1', kind: 'update' as const,
    fields: { firstName: 'Ana' }, baseVersion: 1, authoredAt: 10, deviceId: 'dev-1',
    status: 'pending' as const, retries: 0,
  };

  it('does nothing when offline', async () => {
    setOnline(false);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.mocked(db.listPendingSyncOps).mockResolvedValue([pendingOp] as never);
    await syncEngine.flush();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns early when there are no pending ops', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.mocked(db.listPendingSyncOps).mockResolvedValue([]);
    await syncEngine.flush();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends the CSRF token and credentials, then applies an "applied" outcome', async () => {
    vi.mocked(db.listPendingSyncOps).mockResolvedValue([pendingOp] as never);
    vi.mocked(db.getSnapshot).mockResolvedValue({
      entityType: 'beneficiary', entityId: 'b1', version: 1, lastSyncedAt: 1, data: { firstName: 'Ana' },
    } as never);
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        outcomes: [{ opId: 'op-1', result: 'applied', version: 9, entityId: 'b1' }],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    await syncEngine.flush();

    const [, init] = fetchMock.mock.calls[0]!;
    expect(init.headers['X-CSRF-Token']).toBe('tok123');
    expect(init.credentials).toBe('include');
    expect(db.markSyncOpDone).toHaveBeenCalledWith('op-1', expect.objectContaining({ opId: 'op-1' }));
    expect(db.upsertSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({ entityId: 'b1', version: 9, data: { firstName: 'Ana' } }),
    );
  });

  it('marks every op in the batch as errored on a non-ok HTTP response', async () => {
    vi.mocked(db.listPendingSyncOps).mockResolvedValue([pendingOp] as never);
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 503, json: async () => ({}) });
    vi.stubGlobal('fetch', fetchMock);
    await syncEngine.flush();
    expect(db.markSyncOpError).toHaveBeenCalledWith('op-1', 'HTTP 503', 1);
  });

  it('records conflict rows and marks the op as conflict on a "conflict" outcome', async () => {
    vi.mocked(db.listPendingSyncOps).mockResolvedValue([pendingOp] as never);
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        outcomes: [{
          opId: 'op-1', result: 'conflict', entityId: 'b1',
          conflicts: [{ field: 'firstName', baseValue: 'A', currentValue: 'B', proposedValue: 'C' }],
        }],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);
    await syncEngine.flush();
    expect(db.markSyncOpConflict).toHaveBeenCalledWith('op-1');
    expect(db.upsertConflict).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'op-1-firstName', field: 'firstName', entityId: 'b1', resolvedAt: null }),
    );
  });

  it('marks the op done on a "dropped" outcome (server no-op)', async () => {
    vi.mocked(db.listPendingSyncOps).mockResolvedValue([pendingOp] as never);
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ outcomes: [{ opId: 'op-1', result: 'dropped', entityId: 'b1' }] }),
    });
    vi.stubGlobal('fetch', fetchMock);
    await syncEngine.flush();
    expect(db.markSyncOpDone).toHaveBeenCalledWith('op-1', expect.objectContaining({ opId: 'op-1' }));
  });

  it('bumps retries on an "error" outcome', async () => {
    vi.mocked(db.listPendingSyncOps).mockResolvedValue([pendingOp] as never);
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ outcomes: [{ opId: 'op-1', result: 'error', message: 'boom', entityId: 'b1' }] }),
    });
    vi.stubGlobal('fetch', fetchMock);
    await syncEngine.flush();
    expect(db.markSyncOpError).toHaveBeenCalledWith('op-1', 'boom', 1);
  });

  it('on a network throw below MAX_RETRIES marks the op with the raw error', async () => {
    vi.mocked(db.listPendingSyncOps).mockResolvedValue([{ ...pendingOp, retries: 0 }] as never);
    const fetchMock = vi.fn().mockRejectedValue(new Error('ECONNRESET'));
    vi.stubGlobal('fetch', fetchMock);
    await syncEngine.flush();
    expect(db.markSyncOpError).toHaveBeenCalledWith('op-1', 'ECONNRESET', 1);
  });

  it('on a network throw at MAX_RETRIES-1 marks the op as retries_exceeded', async () => {
    vi.mocked(db.listPendingSyncOps).mockResolvedValue([{ ...pendingOp, retries: 4 }] as never);
    const fetchMock = vi.fn().mockRejectedValue(new Error('ECONNRESET'));
    vi.stubGlobal('fetch', fetchMock);
    await syncEngine.flush();
    expect(db.markSyncOpError).toHaveBeenCalledWith('op-1', 'retries_exceeded: ECONNRESET', 5);
  });

  it('batches in groups of 50 (two posts for 60 ops)', async () => {
    const ops = Array.from({ length: 60 }, (_, i) => ({ ...pendingOp, opId: `op-${i}` }));
    vi.mocked(db.listPendingSyncOps).mockResolvedValue(ops as never);
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ outcomes: [] }) });
    vi.stubGlobal('fetch', fetchMock);
    await syncEngine.flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('is re-entrant safe: a second concurrent flush is a no-op', async () => {
    vi.mocked(db.listPendingSyncOps).mockResolvedValue([pendingOp] as never);
    let resolveFetch!: (v: unknown) => void;
    const fetchMock = vi.fn().mockReturnValue(new Promise((r) => { resolveFetch = r; }));
    vi.stubGlobal('fetch', fetchMock);
    const first = syncEngine.flush();
    const second = syncEngine.flush(); // should bail because flushing=true
    resolveFetch({ ok: true, json: async () => ({ outcomes: [] }) });
    await Promise.all([first, second]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

// ── pullAll / pullEntity ──────────────────────────────────────────────────────
describe('syncEngine.pullAll', () => {
  it('skips entirely when offline', async () => {
    setOnline(false);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await syncEngine.pullAll();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('pulls a page, upserts each item snapshot, and advances the cursor', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        items: [{ id: 'b1', version: 2, lastSyncedAt: '2026-01-01T00:00:00.000Z', data: { firstName: 'Ana' } }],
        cursor: 'cur-2',
        hasMore: false,
      }),
    });
    vi.stubGlobal('fetch', fetchMock);
    await syncEngine.pullAll();
    expect(db.upsertSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({ entityType: 'beneficiary', entityId: 'b1', version: 2 }),
    );
    expect(db.setPullCursor).toHaveBeenCalledWith('beneficiary', 'cur-2');
  });

  it('stops the pull loop when a page returns a non-ok response', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 500 });
    vi.stubGlobal('fetch', fetchMock);
    await syncEngine.pullAll();
    expect(db.upsertSnapshot).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1); // single entity, returns on first non-ok
  });

  it('defaults a missing lastSyncedAt to now', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ items: [{ id: 'b1', version: 1, lastSyncedAt: null, data: {} }], cursor: null, hasMore: false }),
    });
    vi.stubGlobal('fetch', fetchMock);
    const before = Date.now();
    await syncEngine.pullAll();
    const call = vi.mocked(db.upsertSnapshot).mock.calls[0]![0];
    expect(call.lastSyncedAt).toBeGreaterThanOrEqual(before);
  });
});

// ── start / stop / subscribe ──────────────────────────────────────────────────
describe('syncEngine lifecycle', () => {
  it('subscribe pushes the current pending count and returns an unsubscribe', async () => {
    vi.mocked(db.countPendingSyncOps).mockResolvedValue(4);
    const listener = vi.fn();
    const unsub = syncEngine.subscribe(listener);
    await new Promise((r) => setTimeout(r, 0));
    expect(listener).toHaveBeenCalledWith(4);
    expect(typeof unsub).toBe('function');
    unsub();
  });

  it('start is idempotent (a second start does not double-register timers)', () => {
    const setIntervalSpy = vi.spyOn(globalThis, 'setInterval');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ outcomes: [], items: [], cursor: null, hasMore: false }) }));
    syncEngine.start();
    const afterFirst = setIntervalSpy.mock.calls.length;
    syncEngine.start(); // guarded by `if (this.flushTimer) return`
    expect(setIntervalSpy.mock.calls.length).toBe(afterFirst);
    syncEngine.stop();
    setIntervalSpy.mockRestore();
  });
});

// ── refreshFormDefinitions (private, reached via onOnline event) ──────────────
describe('syncEngine.refreshFormDefinitions', () => {
  it('mirrors the definitions feed into Dexie', async () => {
    const fetchMock = vi.fn((url: string) => {
      if (url === '/api/forms/definitions') {
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ items: [{ formId: 'f1' }] }) });
      }
      return Promise.resolve({ ok: true, json: async () => ({ outcomes: [], items: [], cursor: null, hasMore: false }) });
    });
    vi.stubGlobal('fetch', fetchMock);
    // start() kicks an immediate refreshFormDefinitions()
    syncEngine.start();
    await new Promise((r) => setTimeout(r, 0));
    expect(db.putFormDefinitions).toHaveBeenCalledWith([
      expect.objectContaining({ formId: 'f1', definition: { formId: 'f1' } }),
    ]);
    syncEngine.stop();
  });

  it('swallows a 401 without writing definitions', async () => {
    const fetchMock = vi.fn((url: string) => {
      if (url === '/api/forms/definitions') return Promise.resolve({ ok: false, status: 401 });
      return Promise.resolve({ ok: true, json: async () => ({ outcomes: [], items: [], cursor: null, hasMore: false }) });
    });
    vi.stubGlobal('fetch', fetchMock);
    syncEngine.start();
    await new Promise((r) => setTimeout(r, 0));
    expect(db.putFormDefinitions).not.toHaveBeenCalled();
    syncEngine.stop();
  });
});
