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
//  - `popstate`: re-push the original form URL and prompt via `window.confirm`.
//  - Monkey-patch `history.pushState` / `history.replaceState`: Next.js's App
//    Router uses these for ALL client navigation (Link clicks, router.push,
//    router.replace). Wrapping them intercepts programmatic navigation that no
//    DOM event would surface.
//
// `window.confirm` is intentional over PrimeReact `ConfirmDialog`: the
// synchronous return value is required to cancel a `pushState` call in the
// same tick.
//
// Listeners + patches install only while `isDirty` is true and revert on
// cleanup so the hook is a no-op for clean forms.
'use client';

import { useEffect, useRef } from 'react';

export interface UnsavedChangesGuardOptions {
  /** Message shown by the in-app `window.confirm` prompts. */
  confirmMessage?: string;
}

const DEFAULT_MESSAGE = 'You have unsaved changes. Leave anyway?';

/**
 * Guards the current route against accidental navigation while a form is dirty.
 *
 * @param isDirty - When `true`, attaches listeners + patches; when `false`, removes them.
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

    // URL of the form at the moment the guard arms — used by `popstate` to
    // re-push the entry the user just popped away from.
    const formUrl = window.location.href;

    // Native browser unload prompt (tab close / refresh / external nav).
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // Legacy compatibility — some browsers still inspect `returnValue`.
      e.returnValue = '';
    };

    // ─── pushState / replaceState patch ───────────────────────────────────
    // App Router routes Link clicks AND router.push/replace through these.
    // Capture the method references (no `.bind`) so cleanup can restore the
    // exact same function objects the platform installed.
    const originalPushState = window.history.pushState;
    const originalReplaceState = window.history.replaceState;

    // Re-pushing the form URL from `onPopState` must not re-prompt the user.
    const isInternalRepush = (url: string | URL | null | undefined): boolean => {
      if (url == null) return false;
      try {
        return new URL(url, window.location.href).href === formUrl;
      } catch {
        return false;
      }
    };

    const guardedPushState: typeof window.history.pushState = (data, unused, url) => {
      if (isInternalRepush(url)) return originalPushState.call(window.history, data, unused, url);
      if (!window.confirm(messageRef.current)) return;
      return originalPushState.call(window.history, data, unused, url);
    };

    const guardedReplaceState: typeof window.history.replaceState = (data, unused, url) => {
      if (isInternalRepush(url)) return originalReplaceState.call(window.history, data, unused, url);
      if (!window.confirm(messageRef.current)) return;
      return originalReplaceState.call(window.history, data, unused, url);
    };

    const restoreHistory = () => {
      // Only restore if we are still the topmost patch — defensive against
      // (unlikely) nested guards installed in another component meanwhile.
      if (window.history.pushState === guardedPushState) {
        window.history.pushState = originalPushState;
      }
      if (window.history.replaceState === guardedReplaceState) {
        window.history.replaceState = originalReplaceState;
      }
    };

    // ─── popstate (browser back/forward) ──────────────────────────────────
    // By the time popstate fires, `window.location.href` has already changed
    // to the destination. To keep the user on the form, push the captured
    // form URL back onto the stack; if the user confirms the leave, restore
    // the originals before calling history.back() so it isn't re-prompted.
    const onPopState = () => {
      if (!isDirty) return;
      originalPushState.call(window.history, null, '', formUrl);
      if (window.confirm(messageRef.current)) {
        window.removeEventListener('popstate', onPopState);
        restoreHistory();
        window.history.back();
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
    };
  }, [isDirty]);
}
