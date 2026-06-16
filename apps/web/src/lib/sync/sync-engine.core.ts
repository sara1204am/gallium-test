// SyncEngineCore — the React-free, DOM-free body of the sync engine (SYN-003).
//
// This is the relocated heart of the legacy `SyncEngineV3` (src/lib/sync/
// sync-engine.ts). It keeps the same push/pull/3-way-merge contract but:
//   - takes a pluggable `Transport` (so the SharedWorker injects a fetch-based
//     one and tests inject a mock — no `fetch`/`window`/`document` here),
//   - writes the richer `SyncOpRecordV2` op shape with an exponential-backoff
//     retry queue (`nextAttemptAt`) and a dead-letter store,
//   - publishes lifecycle events through an injected `onEvent` callback instead
//     of subscribing main-thread listeners directly.
//
// It is hosted in a single SharedWorker per origin (02-ARCHITECTURE §1.1); the
// `isPrimary()` gate is constant-true there and only meaningful in the
// dedicated-Worker fallback. No `BroadcastChannel`, no tab election.
import type {
  DeviceMeta,
  OpOutcomeV2,
  PullV2Response,
  PushV2Response,
  SyncEntityTypeV2,
} from '@ga10/shared';
import {
  type SyncOpRecordV2,
  enqueueSyncOpV2,
  getPullCursorV2,
  getSnapshotV2,
  listPendingSyncOpsV2,
  markSyncOpConflictV2,
  markSyncOpDeadV2,
  markSyncOpDoneV2,
  markSyncOpErrorV2,
  setPullCursorV2,
  upsertConflictV2,
  upsertSnapshotV2,
} from '@/lib/db/offline-db';
import { computeBackoff } from './backoff';
import { uuidv7 } from './uuidv7';

// ─── Transport ────────────────────────────────────────────────────────────────

export interface TransportResponse {
  status: number;
  body: unknown;
}

/** Minimal HTTP surface the engine needs. The worker injects a fetch-backed
 *  implementation; tests inject a mock. */
export interface Transport {
  post(path: string, body: unknown, headers?: Record<string, string>): Promise<TransportResponse>;
  get(path: string, headers?: Record<string, string>): Promise<TransportResponse>;
}

// ─── Events ─────────────────────────────────────────────────────────────────

export type SyncEvent =
  | { type: 'op_enqueued'; opId: string }
  | { type: 'flush_started' }
  | { type: 'flush_completed'; count: number; latencyMs: number }
  | { type: 'op_applied'; opId: string; entityId: string; version: number }
  | { type: 'op_conflict'; opId: string; entityId: string }
  | { type: 'op_dropped'; opId: string; reason: string }
  | { type: 'op_error'; opId: string; error: string }
  | { type: 'op_dead'; opId: string }
  | { type: 'pull_completed'; entityType: SyncEntityTypeV2; count: number }
  | { type: 'pending_count'; count: number }
  | { type: 'sync_required' };

export type SyncEventListener = (event: SyncEvent) => void;

// ─── Options ────────────────────────────────────────────────────────────────

export interface SyncEngineOptions {
  transport: Transport;
  pushPath: string; // '/api/sync/push/v2'
  pullPath: string; // '/api/sync/pull/v2'
  pullIntervalMs: number; // 60_000
  pushIntervalMs: number; // 30_000
  maxAttempts: number; // 5
  deviceId: string;
  /** Entity types to pull on every tick. */
  entityTypes: readonly SyncEntityTypeV2[];
  /** SharedWorker: always true (single engine/origin). Only meaningful in the
   *  dedicated-Worker fallback where the active-tab check gates flush. */
  isPrimary: () => boolean;
  /** Returns true when the device believes it is online. Injected so the engine
   *  stays DOM-free (the worker wires this to `navigator.onLine`). */
  isOnline: () => boolean;
  /** Device metadata sent with each push request. */
  deviceMeta: DeviceMeta;
  /** Published to the syncStore via the worker port fan-out. */
  onEvent: SyncEventListener;
}

const PUSH_BATCH = 50;
const MAX_PULL_PAGES = 20;

/** Strip local-only lifecycle fields, leaving the wire `SyncOpV2` shape. */
export function stripLocalFields(op: SyncOpRecordV2): {
  opId: string;
  entityType: SyncEntityTypeV2;
  entityId: string;
  kind: SyncOpRecordV2['kind'];
  fields: Record<string, unknown>;
  baseVersion: number | null;
  authoredAt: number;
  deviceId: string;
  clientMeta?: { surface: string; route: string };
} {
  return {
    opId: op.opId,
    entityType: op.entityType,
    entityId: op.entityId,
    kind: op.kind,
    fields: op.fields,
    baseVersion: op.baseVersion,
    authoredAt: op.authoredAt,
    deviceId: op.deviceId,
    ...(op.clientMeta ? { clientMeta: op.clientMeta } : {}),
  };
}

export class SyncEngineCore {
  private flushTimer: ReturnType<typeof setInterval> | null = null;
  private pullTimer: ReturnType<typeof setInterval> | null = null;
  private flushing = false;
  private readonly listeners = new Set<SyncEventListener>();

  constructor(private readonly opts: SyncEngineOptions) {
    this.listeners.add(opts.onEvent);
  }

  // ── Lifecycle ───────────────────────────────────────────────────────────
  start(): void {
    if (this.flushTimer) return;
    this.flushTimer = setInterval(() => void this.tick(), this.opts.pushIntervalMs);
    this.pullTimer = setInterval(() => void this.tickPull(), this.opts.pullIntervalMs);
    void this.tick();
    void this.tickPull();
  }

  stop(): void {
    if (this.flushTimer) clearInterval(this.flushTimer);
    if (this.pullTimer) clearInterval(this.pullTimer);
    this.flushTimer = null;
    this.pullTimer = null;
  }

  /** Subscribe to engine events (Comlink-proxied from a tab). Returns an unsub. */
  subscribeEvents(listener: SyncEventListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(event: SyncEvent): void {
    for (const l of this.listeners) l(event);
  }

  // ── Queue an op ───────────────────────────────────────────────────────────
  async queueOp(
    input: Pick<SyncOpRecordV2, 'entityType' | 'entityId' | 'kind' | 'fields' | 'baseVersion'> &
      Partial<Pick<SyncOpRecordV2, 'clientMeta' | 'enqueuedFrom'>>,
  ): Promise<string> {
    const now = Date.now();
    const op: SyncOpRecordV2 = {
      opId: uuidv7(),
      entityType: input.entityType,
      entityId: input.entityId,
      kind: input.kind,
      fields: input.fields,
      baseVersion: input.baseVersion,
      authoredAt: now,
      deviceId: this.opts.deviceId,
      status: 'pending',
      attempts: 0,
      attemptHistory: [],
      nextAttemptAt: 0,
      createdAt: now,
      enqueuedFrom: input.enqueuedFrom ?? 'ui',
      ...(input.clientMeta ? { clientMeta: input.clientMeta } : {}),
    };
    await enqueueSyncOpV2(op);

    // Optimistic snapshot so the offline UI renders the change immediately.
    const current = await getSnapshotV2(input.entityType, input.entityId);
    if (input.kind === 'delete') {
      if (current) await upsertSnapshotV2({ ...current, softDeleted: true });
    } else {
      await upsertSnapshotV2({
        entityType: input.entityType,
        entityId: input.entityId,
        version: current?.version ?? input.baseVersion ?? 0,
        lastSyncedAt: current?.lastSyncedAt ?? now,
        data: { ...(current?.data ?? {}), ...input.fields },
      });
    }

    this.emit({ type: 'op_enqueued', opId: op.opId });
    if (this.opts.isPrimary() && this.opts.isOnline()) void this.flush();
    return op.opId;
  }

  // ── Push pending ops ────────────────────────────────────────────────────────
  async flush(): Promise<void> {
    if (this.flushing) return;
    if (!this.opts.isOnline()) return;
    this.flushing = true;
    try {
      const pending = await listPendingSyncOpsV2();
      if (pending.length === 0) return;
      this.emit({ type: 'flush_started' });

      for (let i = 0; i < pending.length; i += PUSH_BATCH) {
        const batch = pending.slice(i, i + PUSH_BATCH);
        const ops = batch.map(stripLocalFields);
        const start = now();
        try {
          const res = await this.opts.transport.post(
            this.opts.pushPath,
            { ops, deviceMeta: this.opts.deviceMeta, dryRun: false },
            { 'X-Worker-Request': '1', 'X-Sync-Version': '2' },
          );
          if (res.status < 200 || res.status >= 300) {
            await this.failBatch(batch, `HTTP ${res.status}`);
            continue;
          }
          const outcomes = (res.body as PushV2Response).outcomes;
          for (const outcome of outcomes) {
            const op = batch.find((b) => b.opId === outcome.opId);
            if (!op) continue;
            await this.handleOutcome(op, outcome);
          }
          this.emit({ type: 'flush_completed', count: outcomes.length, latencyMs: now() - start });
        } catch (err) {
          await this.failBatch(batch, (err as Error).message);
        }
      }
    } finally {
      this.flushing = false;
      await this.emitPendingCount();
    }
  }

  /** Bump attempts on a whole batch, dead-lettering ops past `maxAttempts`. */
  private async failBatch(batch: SyncOpRecordV2[], error: string): Promise<void> {
    for (const p of batch) {
      const next = p.attempts + 1;
      if (next >= this.opts.maxAttempts) {
        await markSyncOpDeadV2(p.opId, error);
        this.emit({ type: 'op_dead', opId: p.opId });
      } else {
        const delay = computeBackoff(next);
        await markSyncOpErrorV2(p.opId, error, next, delay);
        this.emit({ type: 'op_error', opId: p.opId, error });
      }
    }
  }

  private async handleOutcome(op: SyncOpRecordV2, outcome: OpOutcomeV2): Promise<void> {
    if (outcome.result === 'applied') {
      await markSyncOpDoneV2(op.opId, op);
      const current = await getSnapshotV2(op.entityType, op.entityId);
      await upsertSnapshotV2({
        entityType: op.entityType,
        entityId: op.entityId,
        version: outcome.version,
        lastSyncedAt: Date.now(),
        data: outcome.snapshot ?? current?.data ?? {},
        freshness: 'fresh',
      });
      this.emit({ type: 'op_applied', opId: op.opId, entityId: outcome.entityId, version: outcome.version });
    } else if (outcome.result === 'dropped') {
      await markSyncOpDoneV2(op.opId, op);
      this.emit({ type: 'op_dropped', opId: op.opId, reason: outcome.reason });
    } else if (outcome.result === 'conflict') {
      await markSyncOpConflictV2(op.opId);
      for (const c of outcome.conflicts) {
        await upsertConflictV2({
          id: `${outcome.opId}-${c.field}`,
          opId: outcome.opId,
          entityType: op.entityType,
          entityId: outcome.entityId,
          field: c.field,
          baseValue: c.baseValue,
          currentValue: c.currentValue,
          proposedValue: c.proposedValue,
          baseVersion: outcome.baseVersion,
          currentVersion: outcome.currentVersion,
          detectedAt: Date.now(),
          resolvedAt: null,
        });
      }
      this.emit({ type: 'op_conflict', opId: op.opId, entityId: outcome.entityId });
    } else {
      // server-side error: retryable → backoff, otherwise dead-letter.
      const next = op.attempts + 1;
      if (!outcome.retryable || next >= this.opts.maxAttempts) {
        await markSyncOpDeadV2(op.opId, outcome.message);
        this.emit({ type: 'op_dead', opId: op.opId });
      } else {
        await markSyncOpErrorV2(op.opId, outcome.message, next, computeBackoff(next), outcome.code);
        this.emit({ type: 'op_error', opId: op.opId, error: outcome.message });
      }
    }
  }

  // ── Pull every registered entity type ───────────────────────────────────────
  async pullAll(): Promise<void> {
    if (!this.opts.isOnline()) return;
    for (const entityType of this.opts.entityTypes) {
      try {
        await this.pullEntity(entityType);
      } catch {
        // Pull is best-effort; retried on the next tick.
      }
    }
  }

  /** Forced full re-sync: drain the outbox, reset all cursors, re-pull from scratch.
   *  Triggered when the server signals `syncRequired` (client data too old). */
  async resync(): Promise<void> {
    await this.flush();
    for (const entityType of this.opts.entityTypes) {
      await setPullCursorV2(entityType, null);
    }
    await this.pullAll();
  }

  private async pullEntity(entityType: SyncEntityTypeV2): Promise<void> {
    let cursor = await getPullCursorV2(entityType);
    let pulled = 0;
    for (let pages = 0; pages < MAX_PULL_PAGES; pages++) {
      const params = new URLSearchParams();
      params.set('entityTypes', entityType);
      if (cursor) params.set(`cursor[${entityType}]`, cursor);
      params.set('limit', '200');
      const res = await this.opts.transport.get(`${this.opts.pullPath}?${params.toString()}`, {
        'X-Worker-Request': '1',
        'X-Sync-Version': '2',
      });
      if (res.status < 200 || res.status >= 300) return;
      const body = res.body as PullV2Response;
      if (body?.syncRequired) this.emit({ type: 'sync_required' });
      const page = body.pages.find((p) => p.entityType === entityType);
      if (!page) return;
      for (const item of page.items) {
        await upsertSnapshotV2({
          entityType,
          entityId: item.id,
          version: item.version,
          lastSyncedAt: new Date(item.lastSyncedAt).getTime(),
          data: item.data,
          freshness: item.freshness ?? 'fresh',
        });
        pulled++;
      }
      for (const tomb of page.tombstones ?? []) {
        const snap = await getSnapshotV2(entityType, tomb.entityId);
        if (snap) await upsertSnapshotV2({ ...snap, softDeleted: true });
      }
      if (page.cursor) cursor = page.cursor;
      await setPullCursorV2(entityType, cursor);
      if (!page.hasMore) break;
    }
    this.emit({ type: 'pull_completed', entityType, count: pulled });
  }

  private async emitPendingCount(): Promise<void> {
    const pending = await listPendingSyncOpsV2();
    this.emit({ type: 'pending_count', count: pending.length });
  }

  // ── Ticks gated by the primary check (constant-true under SharedWorker) ──────
  private async tick(): Promise<void> {
    if (this.opts.isPrimary()) await this.flush();
  }

  private async tickPull(): Promise<void> {
    if (this.opts.isPrimary()) await this.pullAll();
  }
}

/** `performance.now()` when available (worker), else `Date.now()`. */
function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}
