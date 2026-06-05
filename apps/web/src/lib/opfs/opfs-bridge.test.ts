// OPFS worker API (UPL-002).
//
// The real bridge wraps a dedicated Worker with Comlink; that path needs a
// browser. Here we exercise the worker's `api` object directly against a mock
// `navigator.storage.getDirectory`, covering both the synchronous
// `FileSystemSyncAccessHandle` path and the async writable fallback (and the
// once-per-session warning).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// ─── In-memory OPFS mock ─────────────────────────────────────────────────────

interface MockFile {
  bytes: Uint8Array;
}

class MockSyncAccessHandle {
  constructor(private readonly file: MockFile) {}
  truncate(size: number): void {
    this.file.bytes = this.file.bytes.slice(0, size);
  }
  write(buffer: ArrayBufferView | ArrayBuffer, opts?: { at?: number }): number {
    const at = opts?.at ?? 0;
    const view =
      buffer instanceof ArrayBuffer ? new Uint8Array(buffer) : new Uint8Array(
        (buffer as ArrayBufferView).buffer,
        (buffer as ArrayBufferView).byteOffset,
        (buffer as ArrayBufferView).byteLength,
      );
    const next = new Uint8Array(Math.max(this.file.bytes.length, at + view.length));
    next.set(this.file.bytes, 0);
    next.set(view, at);
    this.file.bytes = next;
    return view.length;
  }
  flush(): void {}
  close(): void {}
}

class MockWritable {
  constructor(private readonly file: MockFile) {}
  async write(data: ArrayBuffer): Promise<void> {
    this.file.bytes = new Uint8Array(data);
  }
  async close(): Promise<void> {}
}

class MockFileHandle {
  kind = 'file' as const;
  constructor(
    public name: string,
    private readonly file: MockFile,
    private readonly withSync: boolean,
  ) {}
  async getFile(): Promise<{ arrayBuffer: () => Promise<ArrayBuffer>; size: number }> {
    const bytes = this.file.bytes;
    return {
      size: bytes.length,
      arrayBuffer: async (): Promise<ArrayBuffer> => {
        const copy = new ArrayBuffer(bytes.byteLength);
        new Uint8Array(copy).set(bytes);
        return copy;
      },
    };
  }
  createSyncAccessHandle?: () => Promise<MockSyncAccessHandle>;
  async createWritable(): Promise<MockWritable> {
    return new MockWritable(this.file);
  }
}

class MockDir {
  kind = 'directory' as const;
  files = new Map<string, MockFileHandle>();
  dirs = new Map<string, MockDir>();
  constructor(private readonly withSync: boolean) {}
  async getDirectoryHandle(name: string, opts?: { create?: boolean }): Promise<MockDir> {
    let d = this.dirs.get(name);
    if (!d) {
      if (!opts?.create) throw new DOMException('NotFound', 'NotFoundError');
      d = new MockDir(this.withSync);
      this.dirs.set(name, d);
    }
    return d;
  }
  async getFileHandle(name: string, opts?: { create?: boolean }): Promise<MockFileHandle> {
    let fh = this.files.get(name);
    if (!fh) {
      if (!opts?.create) throw new DOMException('NotFound', 'NotFoundError');
      const file: MockFile = { bytes: new Uint8Array(0) };
      fh = new MockFileHandle(name, file, this.withSync);
      if (this.withSync) {
        fh.createSyncAccessHandle = async () => new MockSyncAccessHandle(file);
      }
      this.files.set(name, fh);
    }
    return fh;
  }
  async removeEntry(name: string): Promise<void> {
    if (!this.files.delete(name) && !this.dirs.delete(name)) {
      throw new DOMException('NotFound', 'NotFoundError');
    }
  }
  async *entries(): AsyncIterable<[string, MockFileHandle | MockDir]> {
    for (const [k, v] of this.files) yield [k, v];
    for (const [k, v] of this.dirs) yield [k, v];
  }
}

function installOpfs(root: MockDir): void {
  vi.stubGlobal('navigator', {
    storage: { getDirectory: async () => root },
  });
}

async function loadApi(): Promise<typeof import('@/workers/opfs.worker')> {
  vi.resetModules();
  return import('@/workers/opfs.worker');
}

beforeEach(() => {
  vi.restoreAllMocks();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('opfs writeBlob — sync access handle path', () => {
  it('writes via the sync handle when available and reads back', async () => {
    const root = new MockDir(true);
    installOpfs(root);
    const { __opfsApi, __resetWarnLatch } = await loadApi();
    __resetWarnLatch();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const payload = new Uint8Array([1, 2, 3, 4]).buffer;
    await __opfsApi.writeBlob('uploads/a.bin', payload);
    const back = await __opfsApi.readBlob('uploads/a.bin');
    expect(new Uint8Array(back)).toEqual(new Uint8Array([1, 2, 3, 4]));
    // Sync path must NOT emit the fallback warning.
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('opfs writeBlob — async fallback path', () => {
  it('uses the writable stream and warns exactly once per session', async () => {
    const root = new MockDir(false); // no createSyncAccessHandle
    installOpfs(root);
    const { __opfsApi, __resetWarnLatch } = await loadApi();
    __resetWarnLatch();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    await __opfsApi.writeBlob('uploads/a.bin', new Uint8Array([9]).buffer);
    await __opfsApi.writeBlob('uploads/b.bin', new Uint8Array([8]).buffer);

    const a = await __opfsApi.readBlob('uploads/a.bin');
    expect(new Uint8Array(a)).toEqual(new Uint8Array([9]));
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe('opfs deleteBlob / listBlobs', () => {
  it('lists files under a prefix and deletes them', async () => {
    const root = new MockDir(true);
    installOpfs(root);
    const { __opfsApi } = await loadApi();

    await __opfsApi.writeBlob('uploads/a.bin', new Uint8Array([1]).buffer);
    await __opfsApi.writeBlob('uploads/b.bin', new Uint8Array([2, 2]).buffer);

    const list = await __opfsApi.listBlobs('uploads');
    expect(list.map((e) => e.path).sort()).toEqual(['uploads/a.bin', 'uploads/b.bin']);
    expect(list.find((e) => e.path === 'uploads/b.bin')?.size).toBe(2);

    await __opfsApi.deleteBlob('uploads/a.bin');
    const after = await __opfsApi.listBlobs('uploads');
    expect(after.map((e) => e.path)).toEqual(['uploads/b.bin']);

    // Deleting a missing blob is a no-op.
    await expect(__opfsApi.deleteBlob('uploads/missing.bin')).resolves.toBeUndefined();
    // Listing a missing prefix yields [].
    expect(await __opfsApi.listBlobs('nope')).toEqual([]);
  });
});
