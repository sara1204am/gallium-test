// OPFS worker (UPL-002).
//
// Reads/writes file blobs in the Origin Private File System off the main thread.
// `FileSystemSyncAccessHandle` (the fast, synchronous API) is **only** valid
// inside a Worker scope — that is the whole reason this lives in a worker rather
// than `lib/opfs`. When the sync handle is unavailable (older browsers, Safari
// quirks) we fall back to the async `createWritable()` stream and warn once.
//
// Exposed via Comlink as `OpfsApi`. The main-thread bridge
// (`lib/opfs/worker-bridge.ts`) wraps this with `Comlink.wrap`.
import * as Comlink from 'comlink';
import type { OpfsApi, OpfsBlobEntry } from './shared/worker-protocol';

// Minimal local worker-scope/OPFS typings. We avoid a top-level
// `/// <reference lib="webworker" />` (see workers/AGENTS.md) and the DOM lib
// does not ship `FileSystemSyncAccessHandle`, so we model the slice we use.
interface SyncAccessHandle {
  write(buffer: ArrayBufferView | ArrayBuffer, opts?: { at?: number }): number;
  flush(): void;
  close(): void;
  truncate(size: number): void;
}
interface SyncCapableFileHandle extends FileSystemFileHandle {
  createSyncAccessHandle?: () => Promise<SyncAccessHandle>;
}
interface DirEntriesHandle extends FileSystemDirectoryHandle {
  entries: () => AsyncIterable<[string, FileSystemHandle]>;
}

// One-shot warning latch: the fallback notice is emitted at most once per
// worker session (per UPL-002 AC), not on every write.
let warnedNoSyncHandle = false;

function splitPath(path: string): { dirs: string[]; name: string } {
  const segments = path.split('/').filter(Boolean);
  const name = segments.pop();
  if (!name) throw new Error(`opfs: invalid path "${path}"`);
  return { dirs: segments, name };
}

async function resolveDir(
  dirs: string[],
  create: boolean,
): Promise<FileSystemDirectoryHandle> {
  let dir = await navigator.storage.getDirectory();
  for (const segment of dirs) {
    dir = await dir.getDirectoryHandle(segment, { create });
  }
  return dir;
}

const api: OpfsApi = {
  async writeBlob(path: string, data: ArrayBuffer): Promise<void> {
    const { dirs, name } = splitPath(path);
    const dir = await resolveDir(dirs, true);
    const fh = (await dir.getFileHandle(name, { create: true })) as SyncCapableFileHandle;

    if (typeof fh.createSyncAccessHandle === 'function') {
      try {
        const sah = await fh.createSyncAccessHandle();
        try {
          sah.truncate(0);
          sah.write(new Uint8Array(data), { at: 0 });
          sah.flush();
        } finally {
          sah.close();
        }
        return;
      } catch {
        // Fall through to the async writable stream below.
      }
    }

    if (!warnedNoSyncHandle) {
      warnedNoSyncHandle = true;
      // biome-ignore lint/suspicious/noConsole: intentional one-shot diagnostic (UPL-002 AC) — surfaces the slower async OPFS fallback to devs.
      console.warn(
        'opfs.worker: FileSystemSyncAccessHandle unavailable; using async writable fallback',
      );
    }
    const writable = await fh.createWritable();
    await writable.write(data);
    await writable.close();
  },

  async readBlob(path: string): Promise<ArrayBuffer> {
    const { dirs, name } = splitPath(path);
    const dir = await resolveDir(dirs, false);
    const fh = await dir.getFileHandle(name, { create: false });
    const file = await fh.getFile();
    return file.arrayBuffer();
  },

  async deleteBlob(path: string): Promise<void> {
    const { dirs, name } = splitPath(path);
    try {
      const dir = await resolveDir(dirs, false);
      await dir.removeEntry(name);
    } catch {
      // No-op if the entry/directory does not exist.
    }
  },

  async listBlobs(prefix: string): Promise<OpfsBlobEntry[]> {
    const dirs = prefix.split('/').filter(Boolean);
    let dir: FileSystemDirectoryHandle;
    try {
      dir = await resolveDir(dirs, false);
    } catch {
      return [];
    }
    const out: OpfsBlobEntry[] = [];
    const cleanPrefix = dirs.join('/');
    for await (const [name, handle] of (dir as DirEntriesHandle).entries()) {
      if (handle.kind === 'file') {
        const file = await (handle as FileSystemFileHandle).getFile();
        out.push({ path: cleanPrefix ? `${cleanPrefix}/${name}` : name, size: file.size });
      }
    }
    return out;
  },
};

// Expose only inside a real worker scope. In a Node/test environment there is
// no `WorkerGlobalScope`, and `Comlink.expose(api)` would throw referencing the
// absent worker `self`; guarding keeps the module importable for unit tests.
if (typeof (globalThis as { WorkerGlobalScope?: unknown }).WorkerGlobalScope !== 'undefined') {
  Comlink.expose(api);
}

/** Test/teardown hook — reset the once-per-session fallback warning latch. */
export function __resetWarnLatch(): void {
  warnedNoSyncHandle = false;
}

// Exported for unit testing the API in isolation (the worker bridge wraps the
// Comlink endpoint in production).
export { api as __opfsApi };
export type { OpfsApi };
