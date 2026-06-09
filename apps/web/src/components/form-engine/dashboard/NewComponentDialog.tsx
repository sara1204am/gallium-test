'use client';

// Form Engine — Dashboard "New component" dialog.
//
// A small themed PrimeReact Dialog launched from the Components section header.
// Collects a component name (+ optional description) and creates it via
// `useCreateComponent()`. On success it closes and reports through the global
// Toast context; the project-overview + components queries are invalidated by
// the hook so the new card appears without a manual refresh.

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { AppDialog } from '@/components/ui/AppDialog';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { useToast } from '@/context/ToastContext';
import { useCreateComponent } from '../hooks/useFormEngine';

export interface NewComponentDialogProps {
  visible: boolean;
  onHide: () => void;
}

export function NewComponentDialog({
  visible,
  onHide,
}: NewComponentDialogProps) {
  const t = useTranslations('formEngine.dashboard');
  const toast = useToast();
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
          toast.success(
            t('newComponentSuccessTitle'),
            t('newComponentSuccessDetail', { name: component.name }),
          );
          close();
        },
        onError: (err) => {
          toast.error(
            t('newComponentErrorTitle'),
            err instanceof Error ? err.message : t('newComponentErrorGeneric'),
          );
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
