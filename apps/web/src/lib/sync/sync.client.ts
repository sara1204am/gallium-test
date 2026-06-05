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

/** Memoised Comlink remote to the sync engine (one per tab; one engine/origin).
 *  The worker is constructed inside `createEngineEndpoint` with an INLINE
 *  `new (Shared)Worker(new URL('…', import.meta.url))` so the bundler emits a
 *  real worker chunk. Do NOT hoist the URL back out into a variable/function —
 *  that makes the bundler ship `sync.worker.ts` as a raw `video/mp2t` asset and
 *  the worker fails to load (see the note in shared-worker-port.ts). */
export function getSyncClient(): Comlink.Remote<SyncApi> {
  if (_remote) return _remote;
  _endpoint = createEngineEndpoint();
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
