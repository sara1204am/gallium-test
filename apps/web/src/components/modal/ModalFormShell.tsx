// `<ModalFormShell>` — glue between `<RouteModal>` and a chrome-agnostic form
// body for intercepted `@modal/(.)…` routes.
//
// It owns the small client-side wiring every interceptor needs:
//  - tracks the body's `isDirty` (via `onDirtyChange`) and forwards it to
//    `<RouteModal>` so the discard-changes guard fires;
//  - builds the `onDone` callback: `router.back()` + `router.refresh()` so the
//    modal closes and the list behind it refetches;
//  - optionally renders a STATIC footer (Cancel + Submit) when the body opts in
//    via `formId` — the Submit button targets the form by id, so the buttons
//    stay pinned while only the fields scroll. The body reports its `saving`
//    state through `onSavingChange` so the footer's spinner reflects it.
//
// The form body is supplied via a render prop so the shell stays generic
// across entities.
'use client';

import { useCallback, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { RouteModal } from './RouteModal';
import type { RouteModalSize } from '@ga10/shared';
import { useTrackDirty } from '@/hooks/useTrackDirty';

export interface ModalFormBodyArgs {
  /** Pass to the body's `onDone` — closes the modal + refreshes the list. */
  onDone: () => void;
  /** Pass to the body's `onDirtyChange` — wires the modal dirty-guard. */
  onDirtyChange: (dirty: boolean) => void;
  /** Pass to the body's `onSavingChange` — drives the footer submit spinner. */
  onSavingChange: (saving: boolean) => void;
  /** The form `id` the body must set on its `<form>` so the footer can submit it. */
  formId: string;
}

export interface ModalFormShellProps {
  /** next-intl key for the modal title. */
  titleKey: string;
  /** Size preset; defaults to `md`. */
  size?: RouteModalSize;
  /**
   * When set, the shell renders a static footer with a submit button bound to a
   * `<form id={formId}>` in the body (and the body should hide its own actions).
   */
  formId?: string;
  /** Full next-intl key for the footer submit label (used only with `formId`). */
  submitLabelKey?: string;
  /** Renders the chrome-agnostic form body, wired with the supplied callbacks. */
  children: (args: ModalFormBodyArgs) => ReactNode;
}

/**
 * Hosts a form body inside `<RouteModal>` for an intercepted modal route.
 */
export function ModalFormShell({ titleKey, size, formId, submitLabelKey, children }: ModalFormShellProps) {
  const router = useRouter();
  const t = useTranslations();
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  // Feed the global unsaved-changes registry so a forced re-sync (StaleSyncGuard)
  // blocks while this form has uncommitted edits.
  useTrackDirty(isDirty);

  // Modal close + list refetch — the body has no router knowledge of its own.
  const onDone = useCallback(() => {
    router.back();
    router.refresh();
  }, [router]);

  const onDirtyChange = useCallback((dirty: boolean) => setIsDirty(dirty), []);
  const onSavingChange = useCallback((s: boolean) => setSaving(s), []);

  // Static footer — only when the body opts in with `formId`. The submit button
  // uses the HTML `form=` attribute so it can live outside the `<form>` and
  // still submit it.
  const footer = formId ? (
    <div className="flex justify-end gap-2">
      <Button label={t('common.cancel')} severity="secondary" outlined onClick={() => router.back()} disabled={saving} />
      <Button type="submit" form={formId} label={submitLabelKey ? t(submitLabelKey) : t('common.save')} loading={saving} />
    </div>
  ) : undefined;

  return (
    <RouteModal titleKey={titleKey} size={size} isDirty={isDirty} footer={footer}>
      {children({ onDone, onDirtyChange, onSavingChange, formId: formId ?? '' })}
    </RouteModal>
  );
}
