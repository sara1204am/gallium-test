import { useEffect } from 'react';

// Traps keyboard focus inside a modal container while `active`:
//  - moves focus into the container on activate (first focusable, else the
//    container itself — give the container tabIndex={-1}),
//  - cycles Tab / Shift+Tab within the container,
//  - restores focus to the previously-focused element on deactivate/unmount.
// Mirrors what PrimeReact's Dialog provides for the app's custom .g-modal modals.
const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function useFocusTrap(containerRef: React.RefObject<HTMLElement | null>, active: boolean): void {
  useEffect(() => {
    if (!active) return;
    const container = containerRef.current;
    if (!container) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    const focusables = () => Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE));

    const first = focusables()[0];
    (first ?? container).focus({ preventScroll: true });

    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Tab') return;
      const list = focusables();
      if (list.length === 0) {
        e.preventDefault();
        container?.focus({ preventScroll: true });
        return;
      }
      const firstEl = list[0];
      const lastEl = list[list.length - 1];
      const activeEl = document.activeElement;
      if (e.shiftKey) {
        if (activeEl === firstEl || !container?.contains(activeEl)) {
          e.preventDefault();
          lastEl?.focus();
        }
      } else if (activeEl === lastEl || !container?.contains(activeEl)) {
        e.preventDefault();
        firstEl?.focus();
      }
    }

    container.addEventListener('keydown', onKeyDown);
    return () => {
      container.removeEventListener('keydown', onKeyDown);
      previouslyFocused?.focus?.({ preventScroll: true });
    };
  }, [active, containerRef]);
}
