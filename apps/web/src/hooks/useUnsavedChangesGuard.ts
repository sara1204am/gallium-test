// `useUnsavedChangesGuard` — full-page fallback guard for unsaved form changes.
//
// The modal shell (`<RouteModal>`) already guards every close path through its
// own PrimeReact `ConfirmDialog`. This hook covers the full-page fallback
// (`<FormPageShell>`), where the form lives at a real route and the user can
// leave via the browser chrome (tab close / refresh / back-forward), Next.js
// `<Link>` clicks, or programmatic `router.push` / `router.replace` calls.
//
// Strategy (DOM-only — App Router does not expose `router.events`):
//  - `beforeunload`: prompt the native browser dialog while dirty.
//  - `popstate` + history sentinel: when the guard arms, push a duplicate
//    history entry so the FIRST browser back lands on it without changing the
//    URL. Next.js's own popstate listener sees no URL change and does not
//    re-route, which gives our handler a chance to prompt and either re-push
//    the sentinel (stay) or tear down and forward the back (leave).
//  - Monkey-patch `history.pushState` / `history.replaceState`: Next.js's App
//    Router uses these for ALL programmatic navigation (Link clicks,
//    router.push, router.replace). Wrapping them intercepts what no DOM event
//    would surface.
//
// `window.confirm` is intentional over PrimeReact `ConfirmDialog`: its
// synchronous return value is required to cancel a `pushState` in the same
// tick AND to ack/dismiss the popstate before Next.js's listeners advance.
//
// All side-effects revert on cleanup so the hook is a no-op for clean forms.
'use client';

import { useEffect, useRef } from 'react';

export interface UnsavedChangesGuardOptions {
  /** Message shown by the in-app `window.confirm` prompts. */
  confirmMessage?: string;
}

const DEFAULT_MESSAGE = 'You have unsaved changes. Leave anyway?';

/** Marker placed in `history.state` so we recognise our own sentinel entry. */
const SENTINEL_MARKER = '__ga10UnsavedGuardSentinel';

type SentinelState = { [SENTINEL_MARKER]: true };

function isSentinelState(state: unknown): state is SentinelState {
  return (
    typeof state === 'object' &&
    state !== null &&
    SENTINEL_MARKER in state &&
    (state as Record<string, unknown>)[SENTINEL_MARKER] === true
  );
}

/**
 * Guards the current route against accidental navigation while a form is dirty.
 *
 * @param isDirty - When `true`, installs listeners + patches + sentinel; when `false`, removes them.
 * @param options - Optional `confirmMessage` shown for in-app navigations.
 */
export function useUnsavedChangesGuard(
  isDirty: boolean,
  options?: UnsavedChangesGuardOptions,
): void {
  // Keep the message in a ref so changes do not force listeners to re-bind.
  const messageRef = useRef(options?.confirmMessage ?? DEFAULT_MESSAGE);
  useEffect(() => {
    messageRef.current = options?.confirmMessage ?? DEFAULT_MESSAGE;
  }, [options?.confirmMessage]);

  useEffect(() => {
    if (!isDirty) return;

    // URL of the form when the guard arms — what the sentinel re-pushes to.
    const formUrl = window.location.href;
    const sentinelState: SentinelState = { [SENTINEL_MARKER]: true };

    // Capture originals (no `.bind()` so cleanup can restore the exact function
    // reference the platform installed).
    const originalPushState = window.history.pushState;
    const originalReplaceState = window.history.replaceState;

    // Plant the sentinel. The first browser back press now pops to here:
    // because the URL is unchanged, Next.js's own popstate handler treats it
    // as a no-op and does not re-route, so the form stays mounted.
    originalPushState.call(window.history, sentinelState, '', formUrl);

    // ─── beforeunload (tab close / refresh / hard external nav) ────────────
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };

    // ─── pushState / replaceState patches ──────────────────────────────────
    const guardedPushState: typeof window.history.pushState = (data, unused, url) => {
      // Internal sentinel pushes bypass the prompt.
      if (isSentinelState(data)) {
        return originalPushState.call(window.history, data, unused, url);
      }
      if (!window.confirm(messageRef.current)) return;
      return originalPushState.call(window.history, data, unused, url);
    };

    const guardedReplaceState: typeof window.history.replaceState = (data, unused, url) => {
      if (isSentinelState(data)) {
        return originalReplaceState.call(window.history, data, unused, url);
      }
      if (!window.confirm(messageRef.current)) return;
      return originalReplaceState.call(window.history, data, unused, url);
    };

    const restoreHistory = () => {
      if (window.history.pushState === guardedPushState) {
        window.history.pushState = originalPushState;
      }
      if (window.history.replaceState === guardedReplaceState) {
        window.history.replaceState = originalReplaceState;
      }
    };

    // ─── popstate (browser back / forward) ─────────────────────────────────
    const onPopState = () => {
      if (!isDirty) return;
      if (window.confirm(messageRef.current)) {
        // User wants to leave: detach + step back to actually navigate away.
        window.removeEventListener('popstate', onPopState);
        restoreHistory();
        window.history.back();
      } else {
        // User wants to stay: re-plant the sentinel.
        originalPushState.call(window.history, sentinelState, '', formUrl);
      }
    };

    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('popstate', onPopState);
    window.history.pushState = guardedPushState;
    window.history.replaceState = guardedReplaceState;

    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('popstate', onPopState);
      restoreHistory();
      // NOTE: we intentionally do NOT history.back() the sentinel here. Doing so
      // fires an async popstate that races a post-save router.push (the caller
      // flips isDirty=false then navigates), bouncing the user between the
      // destination and the form. Leaving the sentinel adds one benign extra
      // back-history entry (a duplicate of the form URL); the redirect lands
      // cleanly on the destination.
    };
  }, [isDirty]);
}
