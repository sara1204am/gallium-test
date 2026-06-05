// dataRepository — connectivity-aware backend selection (DATA-003).
//
// `selectBackend()` decides, per call, whether the repository reads/writes
// online (HTTP) or offline (Dexie + sync outbox). Per the phase doc:
//   - status === 'online'  → 'online'  (server is the source of truth)
//   - any other status      → 'offline' (read snapshots, stage writes)
//
// Connectivity itself is owned by the F2 `connectivityStore` (Zustand), which
// does not exist during the F1 phase. To avoid a hard dependency on a
// not-yet-created module, the status is read through an injectable provider:
// F2 calls `setBackendStatusProvider(() => connectivityStore.getState().status)`
// when it lands. Until then we fall back to `navigator.onLine`, and to 'online'
// in non-browser/test environments — degrading gracefully (DATA-003 rollback).
import {
  type OfflineBackendDeps,
  OfflineDataBackend,
} from './offline-backend';
import { configureDataRepository } from './index';
import { onlineBackend } from './online-backend';
import type { SyncEntityTypeV2 } from './types';

/** The connectivity statuses the F2 store can report (REQ-CONN-1). */
export type ConnectivityStatus =
  | 'online'
  | 'offline'
  | 'syncing'
  | 'unstable'
  | 'session_expired'
  | 'error';

export type BackendStatusProvider = () => ConnectivityStatus;

let _statusProvider: BackendStatusProvider | null = null;

/**
 * Inject the connectivity-status source (called by F2 once `connectivityStore`
 * exists). Pass `null` to clear (tests / teardown).
 */
export function setBackendStatusProvider(provider: BackendStatusProvider | null): void {
  _statusProvider = provider;
}

/** Best-effort fallback when no provider is wired yet. */
function fallbackStatus(): ConnectivityStatus {
  if (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') {
    return navigator.onLine ? 'online' : 'offline';
  }
  return 'online';
}

/** The current connectivity status (provider if set, else `navigator.onLine`). */
export function currentStatus(): ConnectivityStatus {
  return (_statusProvider ?? fallbackStatus)();
}

/** Pick the backend for the current connectivity state. */
export function selectBackend(): 'online' | 'offline' {
  return currentStatus() === 'online' ? 'online' : 'offline';
}

// ─── Default wiring ────────────────────────────────────────────────────────────
// Bind the singleton `dataRepository` to both backends + the selector. The
// offline backend stages writes through the sync engine; `queueOp` is bound
// lazily to the SharedWorker shim so this module stays import-safe in tests and
// non-browser contexts (the worker is only constructed when actually used).

const lazyQueueOp: OfflineBackendDeps['queueOp'] = async (input: {
  entityType: SyncEntityTypeV2;
  entityId: string;
  kind: 'create' | 'update' | 'delete';
  fields: Record<string, unknown>;
  baseVersion: number | null;
  clientMeta?: { surface: string; route: string };
}) => {
  const { getSyncClient } = await import('@/lib/sync/sync.client');
  return getSyncClient().queueOp(input);
};

/**
 * Install the offline backend + connectivity selector onto the default
 * repository. Idempotent; safe to call once at app startup (F6) or in tests
 * with an injected `queueOp`/selector.
 */
export function installConnectivityAwareRepository(
  deps: { queueOp?: OfflineBackendDeps['queueOp']; selectBackend?: () => 'online' | 'offline' } = {},
): void {
  const offline = new OfflineDataBackend({ queueOp: deps.queueOp ?? lazyQueueOp });
  configureDataRepository({
    online: onlineBackend,
    offline,
    selectBackend: deps.selectBackend ?? selectBackend,
  });
}
