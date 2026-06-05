// SYN-005 — createEngineEndpoint + fallback gating unit tests.
//
// The engine is hosted in a dedicated module `Worker` (one per tab). The
// original design used a `SharedWorker` (one engine/origin), but Turbopack and
// Webpack only bundle `new Worker(new URL(...))` — a `new SharedWorker(...)`
// ships the worker as a raw `video/mp2t` asset that fails to load. See the note
// in `shared-worker-port.ts`. Cross-tab safety comes from idempotent `opId`s +
// the visible-tab flush gate (`shouldFlushInFallback`).
//
// These tests stub the `Worker` constructor (absent in the node test env) to
// assert createEngineEndpoint returns a dedicated endpoint, the worker is
// named, and teardown terminates it.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  closeEngineEndpoint,
  createEngineEndpoint,
  shouldFlushInFallback,
  supportsSharedWorker,
} from './shared-worker-port';

// ─── Stubs ──────────────────────────────────────────────────────────────────

class FakeWorker {
  static instances: FakeWorker[] = [];
  terminated = false;
  onerror: ((e: unknown) => void) | null = null;
  postMessage = vi.fn();
  constructor(
    public url: URL | string,
    public options: { type?: string; name?: string },
  ) {
    FakeWorker.instances.push(this);
  }
  terminate(): void {
    this.terminated = true;
  }
  addEventListener(): void {}
}

afterEach(() => {
  vi.unstubAllGlobals();
  FakeWorker.instances = [];
});

describe('createEngineEndpoint — dedicated Worker (SYN-005)', () => {
  it('returns a dedicated endpoint backed by a module Worker', () => {
    vi.stubGlobal('Worker', FakeWorker);
    vi.stubGlobal('crypto', { randomUUID: () => 'uuid-1', getRandomValues: globalThis.crypto.getRandomValues });

    const ep = createEngineEndpoint();
    expect(ep.mode).toBe('dedicated');
    expect(ep.endpoint).toBeInstanceOf(FakeWorker);
    expect((ep.host as unknown as FakeWorker).options.type).toBe('module');
    expect((ep.host as unknown as FakeWorker).options.name).toBe('ga10-sync-uuid-1');
  });

  it('each tab gets its own Worker instance (one engine per tab)', () => {
    vi.stubGlobal('Worker', FakeWorker);
    vi.stubGlobal('crypto', { randomUUID: () => 'uuid-x', getRandomValues: globalThis.crypto.getRandomValues });

    const tabA = createEngineEndpoint();
    const tabB = createEngineEndpoint();
    expect(tabA.host).not.toBe(tabB.host);
    expect(FakeWorker.instances).toHaveLength(2);
  });

  it('only the visible tab flushes (cross-tab double-push guard)', () => {
    expect(shouldFlushInFallback('dedicated', 'visible')).toBe(true);
    expect(shouldFlushInFallback('dedicated', 'hidden')).toBe(false);
  });

  it('closeEngineEndpoint terminates the dedicated worker', () => {
    vi.stubGlobal('Worker', FakeWorker);
    vi.stubGlobal('crypto', { randomUUID: () => 'uuid-2', getRandomValues: globalThis.crypto.getRandomValues });
    const ep = createEngineEndpoint();
    closeEngineEndpoint(ep);
    expect((ep.host as unknown as FakeWorker).terminated).toBe(true);
  });

  it('supportsSharedWorker reflects the runtime (informational; not used for hosting)', () => {
    vi.stubGlobal('SharedWorker', undefined);
    expect(supportsSharedWorker()).toBe(false);
  });
});
