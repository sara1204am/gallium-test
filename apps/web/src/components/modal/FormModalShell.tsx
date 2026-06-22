// `<FormModalShell>` — controlled glue between `<FormModal>` and a chrome-agnostic
// form body. The state-driven sibling of `<ModalFormShell>` (which is route-driven).
//
// It owns the small client-side wiring every programmatic modal form needs:
//  - tracks the body's `isDirty` (via `onDirtyChange`) and forwards it to
//    `<FormModal>` so the discard-changes guard fires;
//  - builds the `onDone` callback: clears dirty + calls `onClose` so the modal
//    closes. (Unlike the route shell it does NOT refresh — the form bodies here
//    already invalidate their own queries / emit their own refresh events.)
//  - optionally renders a STATIC footer (Cancel + Submit) when the body opts in
//    via `formId` — the Submit button targets the form by id, so the buttons stay
//    pinned while only the fields scroll. The body reports `saving` through
//    `onSavingChange` so the footer's spinner reflects it.
//
// The form body is supplied via a render prop so the shell stays generic.
'use client';

import { useCallback, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { FormModal } from './FormModal';
import type { RouteModalSize } from '@ga10/shared';
import { useTrackDirty } from '@/hooks/useTrackDirty';

export interface FormModalBodyArgs {
  /** Pass to the body's `onDone` — clears dirty + closes the modal. */
  onDone: () => void;
  /** Pass to the body's `onDirtyChange` — wires the modal dirty-guard. */
  onDirtyChange: (dirty: boolean) => void;
  /** Pass to the body's `onSavingChange` — drives the footer submit spinner. */
  onSavingChange: (saving: boolean) => void;
  /** The form `id` the body must set on its `<form>` so the footer can submit it. */
  formId: string;
}

export interface FormModalShellProps {
  /** Controlled visibility. */
  visible: boolean;
  /** Called to close the modal (cancel / done / discard). */
  onClose: () => void;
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
  children: (args: FormModalBodyArgs) => ReactNode;
}

/**
 * Hosts a form body inside `<FormModal>` for a programmatically-opened modal.
 */
export function FormModalShell({ visible, onClose, titleKey, size, formId, submitLabelKey, children }: FormModalShellProps) {
  const t = useTranslations();
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  // Feed the global unsaved-changes registry so a forced re-sync (StaleSyncGuard)
  // blocks while this form has uncommitted edits — but only while it is open.
  useTrackDirty(visible && isDirty);

  // Body-complete: clear dirty so the guard doesn't fire, then close.
  const onDone = useCallback(() => {
    setIsDirty(false);
    onClose();
  }, [onClose]);

  const onDirtyChange = useCallback((dirty: boolean) => setIsDirty(dirty), []);
  const onSavingChange = useCallback((s: boolean) => setSaving(s), []);

  // Static footer — only when the body opts in with `formId`. The submit button
  // uses the HTML `form=` attribute so it can live outside the `<form>` and still
  // submit it.
  const footer = formId ? (
    <div className="flex justify-end gap-2">
      <Button label={t('common.cancel')} severity="secondary" outlined onClick={onClose} disabled={saving} />
      <Button type="submit" form={formId} label={submitLabelKey ? t(submitLabelKey) : t('common.save')} loading={saving} />
    </div>
  ) : undefined;

  return (
    <FormModal visible={visible} onClose={onClose} titleKey={titleKey} size={size} isDirty={isDirty} footer={footer}>
      {children({ onDone, onDirtyChange, onSavingChange, formId: formId ?? '' })}
    </FormModal>
  );
}
