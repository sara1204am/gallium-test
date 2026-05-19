// `<ModalFormShell>` — glue between `<RouteModal>` and a chrome-agnostic form
// body for intercepted `@modal/(.)…` routes.
//
// It owns the small client-side wiring every interceptor needs:
//  - tracks the body's `isDirty` (via `onDirtyChange`) and forwards it to
//    `<RouteModal>` so the discard-changes guard fires;
//  - builds the `onDone` callback: `router.back()` + `router.refresh()` so the
//    modal closes and the list behind it refetches.
//
// The form body is supplied via a render prop so the shell stays generic
// across entities.
'use client';

import { useCallback, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { RouteModal } from './RouteModal';
import type { RouteModalSize } from '@ga10/shared';

export interface ModalFormBodyArgs {
  /** Pass to the body's `onDone` — closes the modal + refreshes the list. */
  onDone: () => void;
  /** Pass to the body's `onDirtyChange` — wires the modal dirty-guard. */
  onDirtyChange: (dirty: boolean) => void;
}

export interface ModalFormShellProps {
  /** next-intl key for the modal title. */
  titleKey: string;
  /** Size preset; defaults to `md`. */
  size?: RouteModalSize;
  /** Renders the chrome-agnostic form body, wired with the supplied callbacks. */
  children: (args: ModalFormBodyArgs) => ReactNode;
}

/**
 * Hosts a form body inside `<RouteModal>` for an intercepted modal route.
 *
 */
export function ModalFormShell({ titleKey, size, children }: ModalFormShellProps) {
  const router = useRouter();
  const [isDirty, setIsDirty] = useState(false);

  // Modal close + list refetch — the body has no router knowledge of its own.
  const onDone = useCallback(() => {
    router.back();
    router.refresh();
  }, [router]);

  const onDirtyChange = useCallback((dirty: boolean) => {
    setIsDirty(dirty);
  }, []);

  return (
    <RouteModal titleKey={titleKey} size={size} isDirty={isDirty}>
      {children({ onDone, onDirtyChange })}
    </RouteModal>
  );
}
