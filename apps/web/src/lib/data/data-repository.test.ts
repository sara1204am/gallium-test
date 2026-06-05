// dataRepository contract tests — online + offline + selector (DATA-001/002/003).
//
// Covers:
//   - DATA-001: status='online' → getMany hits the API.
//   - DATA-002: status='offline' → getMany reads Dexie syncSnapshot; upsert
//     stages a syncOp and the snapshot updates optimistically.
//   - DATA-003: connectivity-aware selection picks the right backend per call.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  enqueueSyncOpV2,
  getOfflineDb,
  getSnapshotV2,
  listPendingSyncOpsV2,
  upsertSnapshotV2,
} from '@/lib/db/offline-db';
import { type DataBackend, createDataRepository } from './index';
import { OfflineDataBackend } from './offline-backend';
import { selectBackend, setBackendStatusProvider } from './selector';

const DB_NAME = 'ga10-offline';

async function resetDb(): Promise<void> {
  const db = getOfflineDb();
  await db.delete();
  await db.open();
}

afterEach(async () => {
  vi.restoreAllMocks();
  setBackendStatusProvider(null);
  indexedDB.deleteDatabase(DB_NAME);
});

// ─── DATA-001: online backend ────────────────────────────────────────────────

describe('OnlineDataBackend (via repository)', () => {
  it('getMany online fetches from the API', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ rows: [{ id: 'b1', firstName: 'Ana' }], total: 1 }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    const { onlineBackend } = await import('./online-backend');
    const repo = createDataRepository({ online: onlineBackend, selectBackend: () => 'online' });

    const rows = await repo.getMany('beneficiary', { search: 'Ana' });

    expect(fetchSpy).toHaveBeenCalledOnce();
    const url = String(fetchSpy.mock.calls[0]?.[0]);
    expect(url).toContain('/api/beneficiaries');
    expect(url).toContain('search=Ana');
    expect(rows).toEqual([{ id: 'b1', firstName: 'Ana' }]);
  });

  it('upsert online with an id PUTs to the server', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ id: 'b1', firstName: 'Bob' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    const { onlineBackend } = await import('./online-backend');
    const repo = createDataRepository({ online: onlineBackend, selectBackend: () => 'online' });

    await repo.upsert('beneficiary', { id: 'b1', firstName: 'Bob' });

    const [, init] = fetchSpy.mock.calls[0] ?? [];
    expect((init as RequestInit).method).toBe('PUT');
  });

  it('getOne online maps 404 to null', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ error: { code: 'not_found' } }), { status: 404 }),
    );
    const { onlineBackend } = await import('./online-backend');
    const repo = createDataRepository({ online: onlineBackend, selectBackend: () => 'online' });

    await expect(repo.getOne('beneficiary', 'missing')).resolves.toBeNull();
  });
});

// ─── DATA-002: offline backend ───────────────────────────────────────────────

describe('OfflineDataBackend', () => {
  beforeEach(resetDb);

  it('getMany offline reads from Dexie syncSnapshot', async () => {
    await upsertSnapshotV2({
      entityType: 'beneficiary',
      entityId: 'b1',
      version: 3,
      lastSyncedAt: Date.now(),
      data: { firstName: 'Ana' },
    });
    await upsertSnapshotV2({
      entityType: 'beneficiary',
      entityId: 'b2',
      version: 1,
      lastSyncedAt: Date.now(),
      data: { firstName: 'Bob' },
    });

    const offline = new OfflineDataBackend({ queueOp: async () => 'op-x' });
    const rows = await offline.getMany('beneficiary');

    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.id).sort()).toEqual(['b1', 'b2']);
    expect(rows.find((r) => r.id === 'b1')?.firstName).toBe('Ana');
  });

  it('getMany offline applies where filters and skips soft-deleted rows', async () => {
    await upsertSnapshotV2({
      entityType: 'beneficiary',
      entityId: 'b1',
      version: 1,
      lastSyncedAt: Date.now(),
      data: { firstName: 'Ana', status: 'active' },
    });
    await upsertSnapshotV2({
      entityType: 'beneficiary',
      entityId: 'b2',
      version: 1,
      lastSyncedAt: Date.now(),
      data: { firstName: 'Bob', status: 'inactive' },
    });
    await upsertSnapshotV2({
      entityType: 'beneficiary',
      entityId: 'b3',
      version: 1,
      lastSyncedAt: Date.now(),
      softDeleted: true,
      data: { firstName: 'Gone', status: 'active' },
    });

    const offline = new OfflineDataBackend({ queueOp: async () => 'op-x' });
    const rows = await offline.getMany('beneficiary', { where: { status: 'active' } });

    expect(rows.map((r) => r.id)).toEqual(['b1']);
  });

  it('getOne offline returns the snapshot, null for soft-deleted/missing', async () => {
    await upsertSnapshotV2({
      entityType: 'beneficiary',
      entityId: 'b1',
      version: 2,
      lastSyncedAt: Date.now(),
      data: { firstName: 'Ana' },
    });
    const offline = new OfflineDataBackend({ queueOp: async () => 'op-x' });

    await expect(offline.getOne('beneficiary', 'b1')).resolves.toMatchObject({ id: 'b1' });
    await expect(offline.getOne('beneficiary', 'nope')).resolves.toBeNull();
  });

  it('upsert offline stages a syncOp and updates the snapshot optimistically', async () => {
    const queued: unknown[] = [];
    const offline = new OfflineDataBackend({
      queueOp: async (input) => {
        queued.push(input);
        // Mimic the engine's optimistic snapshot write.
        const current = await getSnapshotV2(input.entityType, input.entityId);
        await upsertSnapshotV2({
          entityType: input.entityType,
          entityId: input.entityId,
          version: current?.version ?? input.baseVersion ?? 0,
          lastSyncedAt: Date.now(),
          data: { ...(current?.data ?? {}), ...input.fields },
        });
        return 'op-1';
      },
    });

    const result = await offline.upsert('beneficiary', { id: 'b1', firstName: 'Carol' });

    expect(result.id).toBe('b1');
    expect(queued).toHaveLength(1);
    const snap = await getSnapshotV2('beneficiary', 'b1');
    expect(snap?.data.firstName).toBe('Carol');
  });

  it('upsert offline writes to the real outbox when queueOp delegates to the engine helper', async () => {
    const offline = new OfflineDataBackend({
      queueOp: async (input) => {
        await enqueueSyncOpV2({
          opId: 'op-real',
          entityType: input.entityType,
          entityId: input.entityId,
          kind: input.kind,
          fields: input.fields,
          baseVersion: input.baseVersion,
          authoredAt: Date.now(),
          deviceId: 'dev-1',
          status: 'pending',
          attempts: 0,
          attemptHistory: [],
          nextAttemptAt: 0,
          createdAt: Date.now(),
          enqueuedFrom: 'ui',
        });
        return 'op-real';
      },
    });

    await offline.upsert('beneficiary', { id: 'b9', firstName: 'Dan' });
    const pending = await listPendingSyncOpsV2();
    expect(pending.map((p) => p.entityId)).toContain('b9');
  });

  it('remove offline stages a delete op', async () => {
    const kinds: string[] = [];
    const offline = new OfflineDataBackend({
      queueOp: async (input) => {
        kinds.push(input.kind);
        return 'op-del';
      },
    });
    await offline.remove('beneficiary', 'b1');
    expect(kinds).toEqual(['delete']);
  });
});

// ─── DATA-003: connectivity-aware selection ──────────────────────────────────

describe('selectBackend', () => {
  it('defaults to online when no status provider is set', () => {
    setBackendStatusProvider(null);
    // Provider absent → falls back to navigator.onLine (true in jsdom) → online.
    expect(selectBackend()).toBe('online');
  });

  it("returns 'online' only when the provider reports 'online'", () => {
    setBackendStatusProvider(() => 'online');
    expect(selectBackend()).toBe('online');
  });

  it("returns 'offline' for any non-online status", () => {
    for (const s of ['offline', 'syncing', 'unstable', 'session_expired', 'error'] as const) {
      setBackendStatusProvider(() => s);
      expect(selectBackend()).toBe('offline');
    }
  });

  it('repository routes getMany to the offline backend when offline', async () => {
    let onlineCalls = 0;
    let offlineCalls = 0;
    const online: DataBackend = {
      mode: 'online',
      getOne: async () => null,
      async getMany<T>() {
        onlineCalls++;
        return [] as unknown as T[];
      },
      upsert: async (_t, e) => e,
      remove: async () => {},
      subscribe: () => () => {},
    };
    const offline: DataBackend = {
      mode: 'offline',
      getOne: async () => null,
      async getMany<T>() {
        offlineCalls++;
        return [{ id: 'b1' }] as unknown as T[];
      },
      upsert: async (_t, e) => e,
      remove: async () => {},
      subscribe: () => () => {},
    };
    const repo = createDataRepository({ online, offline, selectBackend: () => 'offline' });

    const rows = await repo.getMany('beneficiary');
    expect(rows).toEqual([{ id: 'b1' }]);
    expect(offlineCalls).toBe(1);
    expect(onlineCalls).toBe(0);
  });
});
