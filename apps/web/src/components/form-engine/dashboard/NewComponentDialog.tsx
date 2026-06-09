'use client';

// Form Engine — Dashboard "New component" dialog.
//
// A small themed PrimeReact Dialog launched from the Components section header.
// Collects a component name (+ optional description) and creates it via
// `useCreateComponent()`. On success it closes and reports through the shared
// Dashboard Toast; the project-overview + components queries are invalidated by
// the hook so the new card appears without a manual refresh.

import { useState, type RefObject } from 'react';
import { useTranslations } from 'next-intl';
import { AppDialog } from '@/components/ui/AppDialog';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import type { Toast } from 'primereact/toast';
import { useCreateComponent } from '../hooks/useFormEngine';

export interface NewComponentDialogProps {
  visible: boolean;
  onHide: () => void;
  toastRef: RefObject<Toast | null>;
}

export function NewComponentDialog({
  visible,
  onHide,
  toastRef,
}: NewComponentDialogProps) {
  const t = useTranslations('formEngine.dashboard');
  const create = useCreateComponent();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  function reset() {
    setName('');
    setDescription('');
  }

  function close() {
    reset();
    onHide();
  }

  function handleCreate() {
    const trimmed = name.trim();
    if (!trimmed) return;
    create.mutate(
      { name: trimmed, description: description.trim() || undefined },
      {
        onSuccess: (component) => {
          toastRef.current?.show({
            severity: 'success',
            summary: t('newComponentSuccessTitle'),
            detail: t('newComponentSuccessDetail', { name: component.name }),
            life: 3500,
          });
          close();
        },
        onError: (err) => {
          toastRef.current?.show({
            severity: 'error',
            summary: t('newComponentErrorTitle'),
            detail:
              err instanceof Error ? err.message : t('newComponentErrorGeneric'),
            life: 5000,
          });
        },
      },
    );
  }

  return (
    <AppDialog
      header={t('newComponentDialogTitle')}
      visible={visible}
      onHide={close}
      style={{ width: '28rem', maxWidth: '92vw' }}
      dismissableMask
      footer={
        <div className="fe-dash-dialog-footer">
          <Button
            label={t('cancel')}
            text
            onClick={close}
            disabled={create.isPending}
          />
          <Button
            label={create.isPending ? t('creating') : t('create')}
            icon="pi pi-plus"
            onClick={handleCreate}
            loading={create.isPending}
            disabled={create.isPending || name.trim() === ''}
          />
        </div>
      }
    >
      <div className="fe-dash-dialog-body">
        <label className="fe-dash-field">
          <span className="fe-dash-field-label">{t('newComponentName')}</span>
          <InputText
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('newComponentNamePlaceholder')}
            autoFocus
          />
        </label>
        <label className="fe-dash-field">
          <span className="fe-dash-field-label">
            {t('newComponentDescription')}
          </span>
          <InputTextarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            autoResize
          />
        </label>
      </div>
    </AppDialog>
  );
}
