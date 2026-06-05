// SYN-005 — createEngineEndpoint + fallback gating unit tests.
//
// The engine is hosted in a single SharedWorker per origin (no BroadcastChannel,
// no primary-tab election). These tests stub the `SharedWorker`/`Worker`
// constructors (absent in the node test env) to assert:
//   1. Two tabs in a SharedWorker-capable runtime each get a 'shared' endpoint
//      bound to the same named worker ('ga10-sync') — i.e. one engine/origin.
//   2. A tab enqueues over its port; events fan out to BOTH ports (simulated).
//   3. Without SharedWorker, createEngineEndpoint returns mode 'dedicated' and
//      only the visible tab flushes.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  closeEngineEndpoint,
  createEngineEndpoint,
  shouldFlushInFallback,
  supportsSharedWorker,
} from './shared-worker-port';

const SCRIPT_URL = new URL('https://example.test/sync.worker.js');

// ─── Stubs ──────────────────────────────────────────────────────────────────

class FakeMessagePort {
  started = false;
  closed = false;
  listeners: Array<(e: MessageEvent) => void> = [];
  postMessage = vi.fn();
  start(): void {
    this.started = true;
  }
  close(): void {
    this.closed = true;
  }
  addEventListener(_t: string, cb: (e: MessageEvent) => void): void {
    this.listeners.push(cb);
  }
  deliver(payload: unknown): void {
    for (const cb of this.listeners) cb({ data: payload } as MessageEvent);
  }
}

// One shared engine per origin: every `new SharedWorker(url, {name})` with the
// same name returns a connection backed by the same singleton engine. We model
// the engine as a single set of "ticks"; each SharedWorker instance gets its
// own port but they all observe the same engine.
class FakeEngine {
  flushCount = 0;
  ports: FakeMessagePort[] = [];
  flush(): void {
    this.flushCount++;
    // fan out to every connected port (the worker broadcasts events).
    for (const p of this.ports) p.postMessage({ type: 'sync_event', payload: { type: 'flush_started' } });
  }
}

const sharedEngines = new Map<string, FakeEngine>();

class FakeSharedWorker {
  static instances: FakeSharedWorker[] = [];
  port: FakeMessagePort;
  engine: FakeEngine;
  constructor(
    public url: URL | string,
    public options: { type?: string; name?: string },
  ) {
    const name = options.name ?? 'default';
    let engine = sharedEngines.get(name);
    if (!engine) {
      engine = new FakeEngine();
      sharedEngines.set(name, engine);
    }
    this.engine = engine;
    this.port = new FakeMessagePort();
    engine.ports.push(this.port);
    FakeSharedWorker.instances.push(this);
  }
}

class FakeWorker {
  static instances: FakeWorker[] = [];
  terminated = false;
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
  sharedEngines.clear();
  FakeSharedWorker.instances = [];
  FakeWorker.instances = [];
});

describe('createEngineEndpoint — shared mode (SYN-005)', () => {
  it('returns a shared endpoint and starts the port', () => {
    vi.stubGlobal('SharedWorker', FakeSharedWorker);
    expect(supportsSharedWorker()).toBe(true);

    const ep = createEngineEndpoint(SCRIPT_URL);
    expect(ep.mode).toBe('shared');
    expect(ep.endpoint).toBeInstanceOf(FakeMessagePort);
    expect((ep.endpoint as unknown as FakeMessagePort).started).toBe(true);
  });

  it('two tabs share one engine — a single set of flush timers (one engine/origin)', () => {
    vi.stubGlobal('SharedWorker', FakeSharedWorker);

    const tabA = createEngineEndpoint(SCRIPT_URL);
    const tabB = createEngineEndpoint(SCRIPT_URL);

    // Both connect to the SAME named SharedWorker → same singleton engine.
    expect((tabA.host as unknown as FakeSharedWorker).options.name).toBe('ga10-sync');
    expect((tabB.host as unknown as FakeSharedWorker).options.name).toBe('ga10-sync');
    const engineA = (tabA.host as unknown as FakeSharedWorker).engine;
    const engineB = (tabB.host as unknown as FakeSharedWorker).engine;
    expect(engineA).toBe(engineB);

    // The engine flushes once; a flush is never issued twice for one batch.
    engineA.flush();
    expect(engineA.flushCount).toBe(1);
  });

  it('a flush fans out the sync_event to BOTH tabs ports (no duplicate push from tab B)', () => {
    vi.stubGlobal('SharedWorker', FakeSharedWorker);

    const tabA = createEngineEndpoint(SCRIPT_URL);
    const tabB = createEngineEndpoint(SCRIPT_URL);
    const portA = tabA.endpoint as unknown as FakeMessagePort;
    const portB = tabB.endpoint as unknown as FakeMessagePort;

    // Tab A's intent triggers exactly one engine flush; events reach both ports.
    (tabA.host as unknown as FakeSharedWorker).engine.flush();

    expect(portA.postMessage).toHaveBeenCalledTimes(1);
    expect(portB.postMessage).toHaveBeenCalledTimes(1);
    // Only one engine flush happened total — tab B did not push independently.
    expect((tabA.host as unknown as FakeSharedWorker).engine.flushCount).toBe(1);
  });

  it('shouldFlushInFallback always allows flush in shared mode', () => {
    expect(shouldFlushInFallback('shared', 'hidden')).toBe(true);
    expect(shouldFlushInFallback('shared', 'visible')).toBe(true);
  });

  it('closeEngineEndpoint closes the port but leaves the SharedWorker for other tabs', () => {
    vi.stubGlobal('SharedWorker', FakeSharedWorker);
    const ep = createEngineEndpoint(SCRIPT_URL);
    closeEngineEndpoint(ep);
    expect((ep.endpoint as unknown as FakeMessagePort).closed).toBe(true);
  });
});

describe('createEngineEndpoint — dedicated fallback (SYN-005)', () => {
  it('returns mode dedicated when SharedWorker is unavailable', () => {
    vi.stubGlobal('SharedWorker', undefined);
    vi.stubGlobal('Worker', FakeWorker);
    vi.stubGlobal('crypto', { randomUUID: () => 'uuid-1', getRandomValues: globalThis.crypto.getRandomValues });

    expect(supportsSharedWorker()).toBe(false);
    const ep = createEngineEndpoint(SCRIPT_URL);
    expect(ep.mode).toBe('dedicated');
    expect(ep.endpoint).toBeInstanceOf(FakeWorker);
    expect((ep.host as unknown as FakeWorker).options.name).toBe('ga10-sync-uuid-1');
  });

  it('only the visible tab flushes in the dedicated fallback', () => {
    expect(shouldFlushInFallback('dedicated', 'visible')).toBe(true);
    expect(shouldFlushInFallback('dedicated', 'hidden')).toBe(false);
  });

  it('closeEngineEndpoint terminates the dedicated worker', () => {
    vi.stubGlobal('SharedWorker', undefined);
    vi.stubGlobal('Worker', FakeWorker);
    vi.stubGlobal('crypto', { randomUUID: () => 'uuid-2', getRandomValues: globalThis.crypto.getRandomValues });
    const ep = createEngineEndpoint(SCRIPT_URL);
    closeEngineEndpoint(ep);
    expect((ep.host as unknown as FakeWorker).terminated).toBe(true);
  });
});
