'use client';

// Form Engine — Workbench "Create blank form" dialog.
//
// Small PrimeReact `Dialog` (~480px) reached from the "+ Add form" dropdown.
// One field — a free-form title (server defaults to a placeholder when empty)
// — plus a Cancel/Create footer. On Create the dialog calls `useCreateWorkbenchForm`
// with `{ componentId, title: title.trim() || undefined, schema: [], status: 'ready' }`
// and, on success, toasts via the workbench's existing `Toast` ref and
// `router.push`-es to the brand-new editor route for the returned `uid`.
//
// Wrapped in `.fe-scope` because PrimeReact portals dialogs to <body>, so the
// FE design tokens (`--fe-*`) wouldn't otherwise cascade in.

import { useEffect, useState, type RefObject } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Dialog } from 'primereact/dialog';
import { InputText } from 'primereact/inputtext';
import type { Toast } from 'primereact/toast';
import { useCreateWorkbenchForm } from '../hooks/useFormEngine';

export interface CreateBlankFormDialogProps {
  visible: boolean;
  onHide: () => void;
  /** Component scope for the new form (`null` if the project has none). */
  componentId?: string | null;
  /** Shared with the parent so toasts stack with the rest of the screen. */
  toastRef: RefObject<Toast | null>;
}

export function CreateBlankFormDialog({
  visible,
  onHide,
  componentId,
  toastRef,
}: CreateBlankFormDialogProps) {
  const t = useTranslations('formEngine.workbench.blankDialog');
  const router = useRouter();
  const create = useCreateWorkbenchForm();
  const [title, setTitle] = useState('');

  // Reset state whenever the dialog re-opens — otherwise a previously-typed
  // title sticks around and gets sent on a future "Create blank form" click.
  useEffect(() => {
    if (visible) setTitle('');
  }, [visible]);

  function handleCreate() {
    if (create.isPending) return;
    const trimmed = title.trim();
    create.mutate(
      {
        componentId: componentId ?? null,
        title: trimmed || undefined,
        schema: [],
        // Skip the AI-ingest pipeline — blank forms are immediately editable.
        status: 'ready',
      },
      {
        onSuccess: (result) => {
          toastRef.current?.show({
            severity: 'success',
            detail: t('createSuccess'),
            life: 3000,
          });
          onHide();
          // The editor route resolves either the 8-hex `uid` or the row `id`;
          // prefer `uid` (stable) and fall back to `id` if a freshly-minted
          // form somehow returned without one.
          const editorKey = result.uid ?? result.id;
          router.push(
            `/admin/form-engine/editor/${encodeURIComponent(editorKey)}`,
          );
        },
        onError: (err) => {
          toastRef.current?.show({
            severity: 'error',
            detail: err instanceof Error ? err.message : t('createError'),
            life: 4000,
          });
        },
      },
    );
  }

  const footer = (
    <div className="fe-wb-blank-dialog-footer">
      <Button
        type="button"
        label={t('cancel')}
        onClick={onHide}
        text
        disabled={create.isPending}
      />
      <Button
        type="button"
        label={create.isPending ? t('creating') : t('create')}
        icon={create.isPending ? 'pi pi-spinner pi-spin' : 'pi pi-check'}
        onClick={handleCreate}
        disabled={create.isPending}
      />
    </div>
  );

  return (
    <Dialog
      visible={visible}
      onHide={onHide}
      header={t('title')}
      footer={footer}
      modal
      draggable={false}
      resizable={false}
      dismissableMask
      closeOnEscape
      className="fe-wb-blank-dialog"
      style={{ width: 'min(480px, 96vw)' }}
    >
      <div className="fe-scope fe-wb-blank-dialog-body">
        <label htmlFor="fe-wb-blank-title" className="fe-wb-blank-dialog-label">
          {t('titleLabel')}
        </label>
        <InputText
          id="fe-wb-blank-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t('titlePlaceholder')}
          autoFocus
          disabled={create.isPending}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleCreate();
            }
          }}
        />
      </div>
    </Dialog>
  );
}
