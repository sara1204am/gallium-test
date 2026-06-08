// Upload worker (UPL-004).
//
// Drains the OPFS-backed `uploadOp` queue on an interval. For each due op it
// presigns a target, reads the blob from OPFS, PUTs it (single or multipart),
// marks it done, and prunes the blob. Transient failures back off; after 5
// attempts the op is dead-lettered. The drain logic lives in
// `lib/upload/upload-queue.ts` (pure, injected I/O) and is unit-tested there;
// this module is the thin browser shell that wires the real I/O + Comlink.
import * as Comlink from 'comlink';
import type { PresignResponse } from '@ga10/shared';
import {
  listPendingUploads,
  markUploadDead,
  markUploadDone,
  markUploadError,
  markUploadInFlight,
} from '@/lib/db/upload-db';
import { getUploadPresign } from '@/lib/api/upload';
import { getOpfsClient } from '@/lib/opfs/worker-bridge';
import { type UploadQueueEvent, runTick } from '@/lib/upload/upload-queue';

// Minimal worker-scope typing (see workers/AGENTS.md: no top-level webworker ref).
interface WorkerScope {
  setInterval(handler: () => void, ms: number): number;
}
const workerSelf = self as unknown as WorkerScope;

/** Tick cadence (ms). The queue gates each op by its own `nextAttemptAt`. */
const TICK_MS = 5_000;

const eventSinks = new Set<(event: UploadQueueEvent) => void>();
function emit(event: UploadQueueEvent): void {
  for (const sink of eventSinks) sink(event);
}

/**
 * PUT `data` to a presigned URL via XHR (fetch exposes no upload progress).
 * Resolves on 2xx; rejects on HTTP error / network failure.
 */
function xhrPut(
  url: string,
  data: ArrayBuffer | Blob,
  headers: Record<string, string>,
  onProgress: (percent: number) => void,
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) onProgress(Math.round((ev.loaded / ev.total) * 100));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new Error(`upload_failed_${xhr.status}`));
    };
    xhr.onerror = () => reject(new Error('network_error'));
    xhr.open('PUT', url);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.send(data);
  });
}

/**
 * Upload the full blob against a presigned target. Single-PUT for small files;
 * for multipart, slice into `chunkSize` parts against the part-URL template
 * (`...&partNumber=` is appended per part).
 */
async function putBlob(
  presigned: PresignResponse,
  data: ArrayBuffer,
  onProgress: (percent: number) => void,
): Promise<void> {
  if (!presigned.multipart) {
    await xhrPut(presigned.url, data, presigned.headers, onProgress);
    return;
  }
  const chunkSize = presigned.chunkSize ?? 10 * 1024 * 1024;
  const blob = new Blob([data]);
  const totalParts = Math.max(1, Math.ceil(blob.size / chunkSize));
  for (let part = 1; part <= totalParts; part++) {
    const start = (part - 1) * chunkSize;
    const slice = blob.slice(start, Math.min(start + chunkSize, blob.size));
    const partUrl = `${presigned.url}${part}`;
    await xhrPut(partUrl, slice, {}, (pct) => {
      // Aggregate part progress into an overall percentage.
      const overall = Math.round(((part - 1) / totalParts) * 100 + pct / totalParts);
      onProgress(Math.min(100, overall));
    });
  }
}

async function tick(): Promise<number> {
  return runTick({
    isOnline: () => (typeof navigator !== 'undefined' ? navigator.onLine : true),
    now: () => Date.now(),
    listPending: (now) => listPendingUploads(now),
    markInFlight: markUploadInFlight,
    markDone: markUploadDone,
    markError: markUploadError,
    markDead: markUploadDead,
    presign: (input) => getUploadPresign(input, { fromWorker: true }),
    readBlob: (path) => getOpfsClient().readBlob(path),
    deleteBlob: (path) => getOpfsClient().deleteBlob(path),
    putBlob,
    emit,
  });
}

let started = false;
const api = {
  start(): void {
    if (started) return;
    started = true;
    workerSelf.setInterval(() => {
      void tick();
    }, TICK_MS);
    void tick();
  },
  tick,
  on(cb: (event: UploadQueueEvent) => void): () => void {
    eventSinks.add(cb);
    return Comlink.proxy(() => {
      eventSinks.delete(cb);
    }) as unknown as () => void;
  },
};

export type UploadWorkerApi = typeof api;

// Expose only inside a real worker scope (see opfs.worker.ts rationale).
if (typeof (globalThis as { WorkerGlobalScope?: unknown }).WorkerGlobalScope !== 'undefined') {
  Comlink.expose(api);
}

// Exported for unit testing the wiring in isolation.
export { api as __uploadWorkerApi };
