'use client';

// OPFS worker bridge (UPL-002) — main-thread access to the OPFS worker.
//
// `getOpfsClient()` returns a memoised `Comlink.Remote<OpfsApi>` bound to a
// single dedicated Worker. The OPFS sync-access fast path only works inside a
// worker, so this is the only place the upload state machine / upload worker
// touch OPFS. Bytes are passed as `ArrayBuffer`; pass them via
// `Comlink.transfer` (see `writeBlobTransfer`) to avoid a structured-clone copy.
import * as Comlink from 'comlink';
import type { OpfsApi } from '@/workers/shared/worker-protocol';

let _worker: Worker | null = null;
let _remote: Comlink.Remote<OpfsApi> | null = null;

/** Statically analysable worker URL so the bundler emits a separate chunk. */
function workerScriptUrl(): URL {
  return new URL('../../workers/opfs.worker.ts', import.meta.url);
}

/** Memoised Comlink remote to the OPFS worker (one per tab). */
export function getOpfsClient(): Comlink.Remote<OpfsApi> {
  if (_remote) return _remote;
  _worker = new Worker(workerScriptUrl(), { type: 'module' });
  _remote = Comlink.wrap<OpfsApi>(_worker);
  return _remote;
}

/**
 * Write a blob, transferring the underlying `ArrayBuffer` to the worker (zero
 * copy). The buffer is detached on the caller side afterwards — pass a buffer
 * you no longer need on the main thread.
 */
export async function writeBlobTransfer(path: string, data: ArrayBuffer): Promise<void> {
  return getOpfsClient().writeBlob(path, Comlink.transfer(data, [data]));
}

/** Test/teardown hook — terminates the worker and drops the memoised remote. */
export function __resetOpfsClient(): void {
  _worker?.terminate();
  _worker = null;
  _remote = null;
}
