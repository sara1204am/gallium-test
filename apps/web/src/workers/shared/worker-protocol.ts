// Comlink contract between the main thread and the sync worker (SYN-004).
//
// `SyncApi` is the object the worker exposes per connected port. The main-thread
// shim (`sync.client.ts`) wraps a `MessagePort`/`Worker` with `Comlink.wrap`
// and gets a `Comlink.Remote<SyncApi>` whose methods return Promises.
//
// Event delivery: `on(cb)` registers a listener for engine `SyncEvent`s. The
// callback must be passed through `Comlink.proxy` by the caller so it can be
// invoked across the worker boundary; the worker fans every engine event out
// to all subscribed callbacks (one per connected tab/port).
import type { SyncEntityTypeV2 } from '@ga10/shared';
import type { SyncEvent } from '@/lib/sync/sync-engine.core';

/** A queueOp input as it crosses the Comlink boundary (structured-cloneable). */
export interface QueueOpInput {
  entityType: SyncEntityTypeV2;
  entityId: string;
  kind: 'create' | 'update' | 'delete';
  fields: Record<string, unknown>;
  baseVersion: number | null;
  clientMeta?: { surface: string; route: string };
}

export interface SyncApi {
  /** Start the engine's flush/pull intervals (idempotent). */
  start(): void;
  /** Stop the intervals. */
  stop(): void;
  /** Enqueue an op into the outbox; resolves with the new opId. */
  queueOp(input: QueueOpInput): Promise<string>;
  /** Force an immediate push of pending ops. */
  flush(): Promise<void>;
  /** Force an immediate pull of all registered entity types. */
  pullAll(): Promise<void>;
  /** Force a full re-sync: flush, reset all pull cursors, then re-pull from scratch. */
  resync(): Promise<void>;
  /** Wipe all offline data (force-logout / account switch). */
  wipeLocalData(): Promise<void>;
  /**
   * Subscribe to engine events. `cb` must be a `Comlink.proxy`-wrapped function.
   * Resolves with an unsubscribe function (also a proxy).
   */
  on(cb: (event: SyncEvent) => void): Promise<() => void>;
}

// ─── OPFS worker contract (UPL-002) ──────────────────────────────────────────
// The OPFS worker (`workers/opfs.worker.ts`) reads/writes file blobs in the
// Origin Private File System off the main thread, using the synchronous
// `FileSystemSyncAccessHandle` when available (only valid inside a worker) and
// falling back to the async writable stream otherwise. Bytes cross the Comlink
// boundary as `ArrayBuffer` (transferable / structured-cloneable); the bridge
// (`lib/opfs/worker-bridge.ts`) wraps a dedicated Worker with `Comlink.wrap`.

/** One blob entry returned by {@link OpfsApi.listBlobs}. */
export interface OpfsBlobEntry {
  path: string;
  size: number;
}

export interface OpfsApi {
  /**
   * Write `data` at `path` (POSIX-style, '/'-separated). Intermediate
   * directories are created. Prefers `FileSystemSyncAccessHandle`; falls back to
   * the async writable stream (and warns once) when the sync handle is absent.
   */
  writeBlob(path: string, data: ArrayBuffer): Promise<void>;
  /** Read the blob at `path`; rejects if it does not exist. */
  readBlob(path: string): Promise<ArrayBuffer>;
  /** Delete the blob at `path`; no-op if it does not exist. */
  deleteBlob(path: string): Promise<void>;
  /** List file blobs directly under `prefix` (non-recursive). */
  listBlobs(prefix: string): Promise<OpfsBlobEntry[]>;
}
