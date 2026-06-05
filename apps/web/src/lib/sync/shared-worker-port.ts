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
 * Create a Comlink endpoint to the sync engine via a dedicated module `Worker`.
 *
 * Why a dedicated Worker (one engine per tab) and not a `SharedWorker`
 * (one engine per origin, the original F1 design): Turbopack — and Webpack's
 * worker-loader — only recognise and bundle `new Worker(new URL('…',
 * import.meta.url))`. `new SharedWorker(new URL(...))` is NOT bundled: the
 * worker file is copied verbatim and served as `video/mp2t`, so the browser
 * rejects the module worker with an opaque load error and every Comlink call
 * hangs silently. Until the bundler supports SharedWorker entries, the engine
 * runs per tab; cross-tab safety comes from idempotent `opId`s (the server
 * dedupes) plus the visible-tab flush gate (`shouldFlushInFallback`).
 *
 * The `new Worker(new URL('…', import.meta.url))` below MUST stay inline and
 * literal — that exact shape is what the bundler statically detects. Do not
 * hoist the URL into a variable/function.
 */
export function createEngineEndpoint(): EngineEndpoint {
  const worker = new Worker(new URL('../../workers/sync.worker.ts', import.meta.url), {
    type: 'module',
    name: `ga10-sync-${crypto.randomUUID()}`,
  });
  worker.onerror = (e) => {
    // biome-ignore lint/suspicious/noConsole: surfaces an otherwise-silent worker load failure.
    console.error('[sync.worker] Worker failed to load', (e as ErrorEvent).message);
  };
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
