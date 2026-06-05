// SharedWorker port wrapper + dedicated-Worker fallback (SYN-005).
//
// The sync engine lives in a single `SharedWorker` per origin so it exists
// exactly once no matter how many tabs are open (02-ARCHITECTURE §1.1). There
// is NO `BroadcastChannel` and NO primary-tab election — tabs are pure
// observers that talk to the one engine over a `MessagePort`.
//
// `createEngineEndpoint` abstracts "give me a Comlink endpoint to the engine":
//   - preferred: `SharedWorker` → returns its `port` (`mode: 'shared'`),
//   - fallback : a dedicated `Worker` (`mode: 'dedicated'`) when `SharedWorker`
//     is unavailable (older Safari/iOS, some Android WebViews). In that mode
//     each tab owns its own engine and only the active (visible) tab should
//     flush — see `shouldFlushInFallback`.

/** What a tab hands to `Comlink.wrap` to talk to the engine. */
export type EngineEndpointTarget = MessagePort | Worker;

export interface EngineEndpoint {
  /** The object Comlink.wrap receives. */
  endpoint: EngineEndpointTarget;
  /** 'dedicated' = fallback, single-tab; 'shared' = one engine for the origin. */
  mode: 'shared' | 'dedicated';
  /** The underlying host (kept so the caller can close it on teardown). */
  host: SharedWorker | Worker;
}

/** True when the current runtime exposes the `SharedWorker` constructor. */
export function supportsSharedWorker(): boolean {
  return typeof SharedWorker !== 'undefined';
}

/**
 * Create a Comlink endpoint to the sync engine, preferring a single
 * `SharedWorker` per origin and degrading to a dedicated `Worker` when
 * `SharedWorker` is unavailable.
 */
export function createEngineEndpoint(scriptUrl: URL): EngineEndpoint {
  if (supportsSharedWorker()) {
    const sw = new SharedWorker(scriptUrl, { type: 'module', name: 'ga10-sync' });
    sw.port.start();
    return { endpoint: sw.port, mode: 'shared', host: sw };
  }
  const worker = new Worker(scriptUrl, { type: 'module', name: `ga10-sync-${crypto.randomUUID()}` });
  return { endpoint: worker, mode: 'dedicated', host: worker };
}

/**
 * In `'shared'` mode the engine is singular, so flush always proceeds. In the
 * `'dedicated'` fallback, only the active (visible) tab may flush so background
 * tabs don't double-push. Pass the document visibility state; defaults to the
 * live `document.visibilityState` when omitted.
 */
export function shouldFlushInFallback(
  mode: EngineEndpoint['mode'],
  visibility: DocumentVisibilityState | undefined = typeof document !== 'undefined'
    ? document.visibilityState
    : 'visible',
): boolean {
  if (mode === 'shared') return true;
  return visibility === 'visible';
}

/** Tear down an endpoint's underlying host (best-effort). */
export function closeEngineEndpoint(ep: EngineEndpoint): void {
  if (ep.mode === 'dedicated') {
    (ep.host as Worker).terminate();
  } else {
    // SharedWorker: close our port; the worker stays alive for other tabs.
    try {
      (ep.host as SharedWorker).port.close();
    } catch {
      // ignore — port may already be closed.
    }
  }
}
