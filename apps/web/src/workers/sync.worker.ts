// Sync worker entry (SYN-004 / SYN-005).
//
// Hosts a single `SyncEngineCore`. The same compiled module serves two runtimes:
//   - SharedWorker (preferred): one engine per origin. Each tab fires a
//     `connect` event delivering a `MessagePort`; we `Comlink.expose` the API
//     on that port and register the tab as an event sink. Engine events fan out
//     to every connected port (no BroadcastChannel, no primary election).
//   - Dedicated Worker (fallback): one engine per tab. We `Comlink.expose` the
//     API directly on `self`. The active-tab flush gating lives on the main
//     thread (`shouldFlushInFallback`), since a worker can't read document
//     visibility.
//
// `isPrimary` is constant-true here: the engine is singular per host. See
// 02-ARCHITECTURE §1.1.
import * as Comlink from 'comlink';
import { getDeviceMeta, wipeAll } from '@/lib/db/device-db';
import { SYNC_REGISTRY } from '@/lib/sync/sync-registry';
import { type SyncEvent, SyncEngineCore } from '@/lib/sync/sync-engine.core';
import { FetchTransport } from '@/lib/sync/transport';
import type { QueueOpInput, SyncApi } from './shared/worker-protocol';

// Minimal local worker-scope typings. We deliberately avoid a top-level
// `/// <reference lib="webworker" />` because it would swap the whole tsc
// program's lib from DOM to WebWorker and break unrelated DOM-typed tests.
// A `connect` event carries the new tab's MessagePort in `ports[0]`.
interface WorkerConnectEvent {
  ports: ReadonlyArray<MessagePort>;
}
interface WorkerScope {
  onconnect?: unknown;
  addEventListener(type: 'online' | 'offline', cb: () => void): void;
  addEventListener(type: 'connect', cb: (e: WorkerConnectEvent) => void): void;
}
const workerSelf = self as unknown as WorkerScope;

// The set of entity types this build syncs. Sourced from the client registry so
// the worker and the rest of the app stay in lock-step. Cast: the legacy client
// registry is keyed by the narrow `SyncEntityType` ('beneficiary') in F0; the
// engine accepts the wider `SyncEntityTypeV2`.
const ENTITY_TYPES = Object.keys(SYNC_REGISTRY) as unknown as ReadonlyArray<
  Parameters<SyncEngineCore['queueOp']>[0]['entityType']
>;

// Fan-out registry: every subscribed callback (one per connected tab/port).
const eventSinks = new Set<(event: SyncEvent) => void>();

let enginePromise: Promise<SyncEngineCore> | null = null;

async function getEngine(): Promise<SyncEngineCore> {
  if (!enginePromise) {
    enginePromise = (async () => {
      const deviceMeta = await getDeviceMeta();
      return new SyncEngineCore({
        transport: new FetchTransport(),
        pushPath: '/api/sync/push/v2',
        pullPath: '/api/sync/pull/v2',
        pullIntervalMs: 60_000,
        pushIntervalMs: 30_000,
        maxAttempts: 5,
        deviceId: deviceMeta.deviceId,
        entityTypes: ENTITY_TYPES,
        // Single engine per host — no tab election. The dedicated-Worker
        // fallback gates flush by visibility on the main thread.
        isPrimary: () => true,
        isOnline: () => (typeof navigator !== 'undefined' ? navigator.onLine : true),
        deviceMeta,
        onEvent: (event) => {
          for (const sink of eventSinks) sink(event);
        },
      });
    })();
  }
  return enginePromise;
}

// Network transitions reach the worker's own `navigator.onLine`; flush/pull on
// reconnect so a tab that went offline catches up without waiting for the tick.
if (typeof workerSelf.addEventListener === 'function') {
  workerSelf.addEventListener('online', () => {
    void getEngine().then((e) => {
      void e.flush();
      void e.pullAll();
    });
  });
}

const api: SyncApi = {
  start: () => {
    void getEngine().then((e) => e.start());
  },
  stop: () => {
    void getEngine().then((e) => e.stop());
  },
  queueOp: async (input: QueueOpInput) => {
    const engine = await getEngine();
    return engine.queueOp(input);
  },
  flush: async () => {
    const engine = await getEngine();
    return engine.flush();
  },
  pullAll: async () => {
    const engine = await getEngine();
    return engine.pullAll();
  },
  resync: async () => {
    const engine = await getEngine();
    return engine.resync();
  },
  wipeLocalData: async () => {
    await wipeAll();
  },
  on: async (cb: (event: SyncEvent) => void) => {
    eventSinks.add(cb);
    return Comlink.proxy(() => {
      eventSinks.delete(cb);
    });
  },
};

// ─── Host wiring ────────────────────────────────────────────────────────────
// SharedWorkerGlobalScope exposes `onconnect`; DedicatedWorkerGlobalScope does
// not. Branch on its presence so one compiled module serves both runtimes.
if ('onconnect' in workerSelf) {
  // SharedWorker: expose the API per connecting tab's MessagePort.
  workerSelf.addEventListener('connect', (e: WorkerConnectEvent) => {
    const port = e.ports[0];
    if (!port) return;
    Comlink.expose(api, port);
    port.start();
  });
} else {
  // Dedicated Worker fallback: expose directly on the worker scope.
  Comlink.expose(api);
}
