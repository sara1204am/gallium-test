// @vitest-environment jsdom
//
// SyncEngineV3 — form-definition refresh wiring (GA10 TASK 2 — Agent D).
//
// We do NOT exercise Dexie here. The offline-db module is mocked at the
// boundary so this spec focuses purely on the engine's scheduling and
// network behaviour around `refreshFormDefinitions`.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db/offline-db', () => ({
  countPendingSyncOps: vi.fn(async () => 0),
  enqueueSyncOp: vi.fn(async () => undefined),
  getPullCursor: vi.fn(async () => null),
  getSnapshot: vi.fn(async () => undefined),
  listPendingSyncOps: vi.fn(async () => []),
  markSyncOpConflict: vi.fn(async () => undefined),
  markSyncOpDone: vi.fn(async () => undefined),
  markSyncOpError: vi.fn(async () => undefined),
  putFormDefinitions: vi.fn(async () => undefined),
  setPullCursor: vi.fn(async () => undefined),
  upsertConflict: vi.fn(async () => undefined),
  upsertSnapshot: vi.fn(async () => undefined),
}));

vi.mock('./sync-registry', () => ({
  SYNC_REGISTRY: {},
  filterToSyncFields: (_t: string, f: Record<string, unknown>): Record<string, unknown> => f,
}));

interface OfflineDbMockShape {
  putFormDefinitions: ReturnType<typeof vi.fn>;
}

async function freshEngine(): Promise<{
  engine: typeof import('./sync-engine');
  db: OfflineDbMockShape;
}> {
  vi.resetModules();
  const engine = await import('./sync-engine');
  const db = (await import('@/lib/db/offline-db')) as unknown as OfflineDbMockShape;
  return { engine, db };
}

function setOnline(online: boolean): void {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: online });
}

beforeEach(() => {
  vi.useFakeTimers();
  setOnline(true);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/forms/definitions')) {
        return new Response(JSON.stringify({ items: [{ formId: 'f1', version: 1, schema: { fields: [] } }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      // Default no-op response for other endpoints flush()/pullAll() may hit.
      return new Response(JSON.stringify({ outcomes: [], items: [], cursor: null, hasMore: false }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }),
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('SyncEngineV3 — refreshFormDefinitions', () => {
  it('hydrates the cache eagerly on start() and again after 5 minutes', async () => {
    const { engine, db } = await freshEngine();
    engine.syncEngine.start();

    // Eager call resolves microtasks.
    await vi.runOnlyPendingTimersAsync();
    const eagerCalls = db.putFormDefinitions.mock.calls.length;
    expect(eagerCalls).toBeGreaterThanOrEqual(1);

    // Advance past the 5-minute interval — at least one more call expected.
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(db.putFormDefinitions.mock.calls.length).toBeGreaterThan(eagerCalls);

    engine.syncEngine.stop();
  });

  it('refreshes when the browser fires "online"', async () => {
    const { engine, db } = await freshEngine();
    engine.syncEngine.start();
    await vi.runOnlyPendingTimersAsync();

    const callsBefore = db.putFormDefinitions.mock.calls.length;
    window.dispatchEvent(new Event('online'));
    await vi.runOnlyPendingTimersAsync();
    expect(db.putFormDefinitions.mock.calls.length).toBeGreaterThan(callsBefore);

    engine.syncEngine.stop();
  });

  it('refreshes when the window receives focus', async () => {
    const { engine, db } = await freshEngine();
    engine.syncEngine.start();
    await vi.runOnlyPendingTimersAsync();

    const callsBefore = db.putFormDefinitions.mock.calls.length;
    window.dispatchEvent(new Event('focus'));
    await vi.runOnlyPendingTimersAsync();
    expect(db.putFormDefinitions.mock.calls.length).toBeGreaterThan(callsBefore);

    engine.syncEngine.stop();
  });

  it('no-ops when offline (no fetch to /api/forms/definitions)', async () => {
    setOnline(false);
    const { engine, db } = await freshEngine();
    const fetchMock = globalThis.fetch as ReturnType<typeof vi.fn>;

    engine.syncEngine.start();
    await vi.runOnlyPendingTimersAsync();
    await vi.advanceTimersByTimeAsync(5 * 60_000);

    const defFetches = fetchMock.mock.calls.filter((c) => String(c[0]).includes('/api/forms/definitions'));
    expect(defFetches.length).toBe(0);
    expect(db.putFormDefinitions).not.toHaveBeenCalled();

    engine.syncEngine.stop();
  });

  it('returns silently on 401 (no cache write)', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({}), { status: 401, headers: { 'Content-Type': 'application/json' } }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const { engine, db } = await freshEngine();
    engine.syncEngine.start();
    await vi.runOnlyPendingTimersAsync();

    expect(db.putFormDefinitions).not.toHaveBeenCalled();
    engine.syncEngine.stop();
  });
});
