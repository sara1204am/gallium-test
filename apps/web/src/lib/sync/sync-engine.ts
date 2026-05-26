'use client';

// SyncEngine v3 — client side.
//
// Flow:
//   1. UI calls `syncEngine.queueOp(type, id, kind, fields, baseVersion)`.
//      Op gets a UUIDv7 + deviceId stamp and lands in Dexie `syncOp`. The UI
//      simultaneously updates the local snapshot so the user sees their
//      change immediately.
//   2. On every interval / network-up / window-focus, `flush()` pushes
//      pending ops in time order to `/api/sync/push`. Each op outcome is
//      handled:
//        - applied  → move to `syncOpDone`, update snapshot
//        - conflict → mark `conflict`, write rows into local `syncConflict`,
//                     leave the op behind for user merge
//        - dropped  → move to `syncOpDone` (server says no-op)
//        - error    → bump retries; retried later.
//   3. `pullSince()` walks the server pull endpoint and refreshes local
//      snapshots. Cursor stored per entity type in Dexie.
//
// Backward-compat exports (`startSyncEngine`, `flushOfflineQueue`,
// `subscribeSyncPending`, `stopSyncEngine`) keep `useOfflineSync` happy.
import type { SerializedFormDefinition } from '@ga10/shared';
import {
  type FormDefinitionRecord,
  type SyncEntityType,
  type SyncOpRecord,
  type SyncConflictRow,
  countPendingSyncOps,
  enqueueSyncOp,
  getPullCursor,
  getSnapshot,
  listPendingSyncOps,
  markSyncOpConflict,
  markSyncOpDone,
  markSyncOpError,
  putFormDefinitions,
  setPullCursor,
  upsertConflict,
  upsertSnapshot,
} from '@/lib/db/offline-db';
import { filterToSyncFields, SYNC_REGISTRY } from './sync-registry';
import { getDeviceId, uuidv7 } from './uuidv7';

const SYNC_INTERVAL_MS = 30_000;
const PULL_INTERVAL_MS = 60_000;
const FORM_DEFINITIONS_INTERVAL_MS = 5 * 60_000;
const MAX_RETRIES = 5;

type SyncListener = (pending: number) => void;

interface PushOutcomeApplied {
  opId: string; result: 'applied'; version: number; entityId: string;
}
interface PushOutcomeDropped {
  opId: string; result: 'dropped'; reason?: string; entityId: string;
}
interface PushOutcomeConflict {
  opId: string; result: 'conflict'; entityId: string;
  conflicts: Array<{ field: string; baseValue: unknown; currentValue: unknown; proposedValue: unknown }>;
}
interface PushOutcomeError {
  opId: string; result: 'error'; message: string; entityId: string;
}
type PushOutcome = PushOutcomeApplied | PushOutcomeDropped | PushOutcomeConflict | PushOutcomeError;

function readCsrf(): string {
  if (typeof document === 'undefined') return '';
  for (const p of document.cookie.split(';')) {
    const [k, ...v] = p.trim().split('=');
    if (k === 'zn45_csrf') return decodeURIComponent(v.join('='));
  }
  return '';
}

class SyncEngineV3 {
  private flushTimer: ReturnType<typeof setInterval> | null = null;
  private pullTimer: ReturnType<typeof setInterval> | null = null;
  private formDefinitionsTimer: ReturnType<typeof setInterval> | undefined;
  private listeners: Set<SyncListener> = new Set();
  private flushing = false;

  start(): void {
    if (this.flushTimer) return;
    this.flushTimer = setInterval(() => void this.flush(), SYNC_INTERVAL_MS);
    this.pullTimer = setInterval(() => void this.pullAll(), PULL_INTERVAL_MS);
    this.formDefinitionsTimer = setInterval(() => {
      void this.refreshFormDefinitions();
    }, FORM_DEFINITIONS_INTERVAL_MS);
    window.addEventListener('online', this.onOnline);
    window.addEventListener('focus', this.onFocus);
    void this.flush();
    void this.pullAll();
    void this.refreshFormDefinitions();
  }

  stop(): void {
    if (this.flushTimer) clearInterval(this.flushTimer);
    if (this.pullTimer) clearInterval(this.pullTimer);
    if (this.formDefinitionsTimer) clearInterval(this.formDefinitionsTimer);
    this.flushTimer = null;
    this.pullTimer = null;
    this.formDefinitionsTimer = undefined;
    window.removeEventListener('online', this.onOnline);
    window.removeEventListener('focus', this.onFocus);
  }

  private onOnline = (): void => {
    void this.flush();
    void this.pullAll();
    void this.refreshFormDefinitions();
  };

  private onFocus = (): void => {
    void this.pullAll();
    void this.refreshFormDefinitions();
  };

  subscribe(listener: SyncListener): () => void {
    this.listeners.add(listener);
    void countPendingSyncOps().then((n) => listener(n));
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    void countPendingSyncOps().then((n) => {
      for (const l of this.listeners) l(n);
    });
  }

  // ── Queue an op ─────────────────────────────────────────────────────────
  async queueOp(input: {
    entityType: SyncEntityType;
    entityId: string;
    kind: 'create' | 'update' | 'delete';
    fields: Record<string, unknown>;
    baseVersion: number | null;
  }): Promise<string> {
    const fields = filterToSyncFields(input.entityType, input.fields);
    const op: SyncOpRecord = {
      opId: uuidv7(),
      entityType: input.entityType,
      entityId: input.entityId,
      kind: input.kind,
      fields,
      baseVersion: input.baseVersion,
      authoredAt: Date.now(),
      deviceId: getDeviceId(),
      status: 'pending',
      retries: 0,
    };
    await enqueueSyncOp(op);

    // Optimistic local snapshot — let the UI render the change immediately.
    const current = await getSnapshot(input.entityType, input.entityId);
    if (input.kind === 'delete') {
      if (current) {
        await upsertSnapshot({
          ...current,
          data: { ...current.data, softDelete: true },
        });
      }
    } else {
      await upsertSnapshot({
        entityType: input.entityType,
        entityId: input.entityId,
        version: current?.version ?? input.baseVersion ?? 0,
        lastSyncedAt: current?.lastSyncedAt ?? Date.now(),
        data: { ...(current?.data ?? {}), ...fields },
      });
    }

    this.notify();
    if (typeof navigator !== 'undefined' && navigator.onLine) void this.flush();
    return op.opId;
  }

  // ── Push pending ops ────────────────────────────────────────────────────
  async flush(): Promise<void> {
    if (this.flushing) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    this.flushing = true;
    try {
      const pending = await listPendingSyncOps();
      if (pending.length === 0) return;

      // Bundle in batches of 50 (matches the server's pushSchema.max).
      const BATCH = 50;
      for (let i = 0; i < pending.length; i += BATCH) {
        const batch = pending.slice(i, i + BATCH);
        const ops = batch.map((p) => ({
          opId: p.opId,
          entityType: p.entityType,
          entityId: p.entityId,
          kind: p.kind,
          fields: p.fields,
          baseVersion: p.baseVersion,
          authoredAt: p.authoredAt,
          deviceId: p.deviceId,
        }));
        try {
          const res = await fetch('/api/sync/push', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': readCsrf() },
            body: JSON.stringify({ ops }),
            credentials: 'include',
          });
          if (!res.ok) {
            for (const p of batch) {
              await markSyncOpError(p.opId, `HTTP ${res.status}`, p.retries + 1);
            }
            continue;
          }
          const body = (await res.json()) as { outcomes: PushOutcome[] };
          for (const outcome of body.outcomes) {
            const op = batch.find((b) => b.opId === outcome.opId);
            if (!op) continue;
            await this.handleOutcome(op, outcome);
          }
        } catch (err) {
          for (const p of batch) {
            if (p.retries + 1 >= MAX_RETRIES) {
              await markSyncOpError(p.opId, `retries_exceeded: ${(err as Error).message}`, p.retries + 1);
            } else {
              await markSyncOpError(p.opId, (err as Error).message, p.retries + 1);
            }
          }
        }
      }
    } finally {
      this.flushing = false;
      this.notify();
    }
  }

  private async handleOutcome(op: SyncOpRecord, outcome: PushOutcome): Promise<void> {
    if (outcome.result === 'applied') {
      await markSyncOpDone(op.opId, op);
      // Refresh the local snapshot version so subsequent edits ride on the
      // server-returned version instead of staying optimistic.
      const current = await getSnapshot(op.entityType, op.entityId);
      await upsertSnapshot({
        entityType: op.entityType,
        entityId: op.entityId,
        version: outcome.version,
        lastSyncedAt: Date.now(),
        data: current?.data ?? {},
      });
    } else if (outcome.result === 'dropped') {
      await markSyncOpDone(op.opId, op);
    } else if (outcome.result === 'conflict') {
      await markSyncOpConflict(op.opId);
      for (const c of outcome.conflicts) {
        const row: SyncConflictRow = {
          id: `${outcome.opId}-${c.field}`,
          opId: outcome.opId,
          entityType: op.entityType,
          entityId: outcome.entityId,
          field: c.field,
          baseValue: c.baseValue,
          currentValue: c.currentValue,
          proposedValue: c.proposedValue,
          detectedAt: Date.now(),
          resolvedAt: null,
        };
        await upsertConflict(row);
      }
    } else {
      await markSyncOpError(op.opId, outcome.message, op.retries + 1);
    }
  }

  // ── Refresh cached form definitions ─────────────────────────────────────
  // Fetch the active form definitions feed and mirror it into Dexie so
  // `Ga10FormsRenderer` can resolve a form's schema while offline. Best-effort:
  // 401/403/network failures are swallowed and retried on the next tick.
  private async refreshFormDefinitions(): Promise<void> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    try {
      const res = await fetch('/api/forms/definitions', { credentials: 'include' });
      if (res.status === 401 || res.status === 403) return;
      if (!res.ok) return;
      const body = (await res.json()) as { items: SerializedFormDefinition[] };
      const cachedAt = Date.now();
      const records: FormDefinitionRecord[] = body.items.map((item) => ({
        formId: item.formId,
        definition: item,
        cachedAt,
      }));
      await putFormDefinitions(records);
    } catch {
      // Best-effort; retried on the next tick.
    }
  }

  // ── Pull every registered entity type ───────────────────────────────────
  async pullAll(): Promise<void> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    for (const entityType of Object.keys(SYNC_REGISTRY) as SyncEntityType[]) {
      try {
        await this.pullEntity(entityType);
      } catch {
        // Pull is best-effort; failures are tried again on the next tick.
      }
    }
  }

  private async pullEntity(entityType: SyncEntityType): Promise<void> {
    let cursor = await getPullCursor(entityType);
    // Page until hasMore=false. Hard cap of 20 pages per pull to keep the
    // tab responsive on very large datasets.
    for (let pages = 0; pages < 20; pages++) {
      const url = new URL('/api/sync/pull', window.location.origin);
      url.searchParams.set('entityType', entityType);
      if (cursor) url.searchParams.set('since', cursor);
      url.searchParams.set('limit', '200');
      const res = await fetch(url.toString(), { credentials: 'include' });
      if (!res.ok) return;
      const body = (await res.json()) as {
        items: Array<{ id: string; version: number; lastSyncedAt: string | null; data: Record<string, unknown> }>;
        cursor: string | null;
        hasMore: boolean;
      };
      for (const item of body.items) {
        await upsertSnapshot({
          entityType,
          entityId: item.id,
          version: item.version,
          lastSyncedAt: item.lastSyncedAt ? new Date(item.lastSyncedAt).getTime() : Date.now(),
          data: item.data,
        });
      }
      if (body.cursor) cursor = body.cursor;
      await setPullCursor(entityType, cursor);
      if (!body.hasMore) break;
    }
  }
}

export const syncEngine = new SyncEngineV3();

// ── Backward-compat ────────────────────────────────────────────────────────
// `useOfflineSync` and a few callers import these names; keep them stable.

export function startSyncEngine(): void { syncEngine.start(); }
export function stopSyncEngine(): void { syncEngine.stop(); }
export function flushOfflineQueue(): Promise<void> { return syncEngine.flush(); }
export function subscribeSyncPending(listener: (pending: number) => void): () => void {
  return syncEngine.subscribe(listener);
}
