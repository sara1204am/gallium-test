// `useUnsavedChangesGuard` — full-page fallback guard for unsaved form changes.
//
// The modal shell (`<RouteModal>`) already guards every close path through its
// own PrimeReact `ConfirmDialog`. This hook covers the full-page fallback
// (`<FormPageShell>`), where the form lives at a real route and the user can
// leave via the browser chrome (tab close / refresh / back-forward) or in-app
// `<Link>` clicks.
//
// Strategy (DOM-only — App Router does not expose `router.events`):
//  - `beforeunload`: prompt the native browser dialog while dirty.
//  - `popstate`: re-push the current entry and prompt via `window.confirm`.
//  - capture-phase `click` on `document`: intercept internal anchor clicks and
//    prompt via `window.confirm`.
//
// Listeners attach only while `isDirty` is true and detach on cleanup so the
// hook is a no-op for clean forms.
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
 * @param isDirty - When `true`, attaches listeners; when `false`, removes them.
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

    // Native browser unload prompt (tab close / refresh / external nav).
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // Legacy compatibility — some browsers still inspect `returnValue`.
      e.returnValue = '';
    };

    // Browser back/forward. App Router has no public `events`; we re-push the
    // current entry to cancel the pop, then ask the user via `window.confirm`.
    // If confirmed, we let the next pop through by detaching ourselves first.
    const onPopState = () => {
      if (!isDirty) return;
      // Re-push the entry the user just popped away from.
      window.history.pushState(null, '', window.location.href);
      if (window.confirm(messageRef.current)) {
        // User accepted: detach so the actual back works, then trigger it.
        window.removeEventListener('popstate', onPopState);
        window.history.back();
      }
    };

    // In-app `<Link>` / `<a>` clicks. Capture phase so we run before Next's
    // own client-router click handler.
    const onDocumentClick = (e: MouseEvent) => {
      if (!isDirty) return;
      // Honour modifier-clicks and middle-clicks (new tab / window).
      if (e.defaultPrevented) return;
      if (e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

      const target = e.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest('a');
      if (!anchor) return;

      const href = anchor.getAttribute('href');
      if (!href) return;
      // Skip new-tab targets and explicit external schemes (mailto:, tel:, …).
      if (anchor.target && anchor.target !== '' && anchor.target !== '_self') return;
      if (anchor.hasAttribute('download')) return;

      // Resolve same-origin: relative hrefs always resolve to current origin.
      let resolved: URL;
      try {
        resolved = new URL(href, window.location.href);
      } catch {
        return;
      }
      if (resolved.origin !== window.location.origin) return;

      if (!window.confirm(messageRef.current)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('popstate', onPopState);
    document.addEventListener('click', onDocumentClick, { capture: true });

    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('popstate', onPopState);
      document.removeEventListener('click', onDocumentClick, { capture: true });
    };
  }, [isDirty]);
}
