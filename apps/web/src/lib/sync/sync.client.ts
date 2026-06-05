'use client';

// Main-thread shim for the sync worker (SYN-004).
//
// `getSyncClient()` returns a memoised `Comlink.Remote<SyncApi>` bound to the
// single SharedWorker (preferred) or a dedicated Worker (fallback). All tabs of
// the origin share one engine via the SharedWorker; the shim is the only place
// the worker is constructed.
//
// Replaces the legacy main-thread `syncEngine` (sync-engine.ts) as the queue
// entry point. Consumers call `(await getSyncClient()).queueOp(...)`.
import * as Comlink from 'comlink';
import {
  type EngineEndpoint,
  createEngineEndpoint,
} from '@/lib/sync/shared-worker-port';
import type { SyncApi } from '@/workers/shared/worker-protocol';

let _remote: Comlink.Remote<SyncApi> | null = null;
let _endpoint: EngineEndpoint | null = null;

/** The bundler rewrites this `new URL(..., import.meta.url)` to the built
 *  worker chunk URL. Kept module-level so it is statically analysable. */
function workerScriptUrl(): URL {
  return new URL('../../workers/sync.worker.ts', import.meta.url);
}

/** Memoised Comlink remote to the sync engine (one per tab; one engine/origin). */
export function getSyncClient(): Comlink.Remote<SyncApi> {
  if (_remote) return _remote;
  _endpoint = createEngineEndpoint(workerScriptUrl());
  _remote = Comlink.wrap<SyncApi>(_endpoint.endpoint);
  return _remote;
}

/** The endpoint mode ('shared' | 'dedicated'); null before first connect. */
export function getEngineMode(): EngineEndpoint['mode'] | null {
  return _endpoint?.mode ?? null;
}

/** Test/teardown hook — drops the memoised remote (does not stop the engine). */
export function __resetSyncClient(): void {
  _remote = null;
  _endpoint = null;
}
