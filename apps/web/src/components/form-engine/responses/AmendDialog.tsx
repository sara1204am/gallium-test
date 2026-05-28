'use client';

// Form Engine — AmendDialog.
//
// Modal dialog for amending a submitted form response.
// Pre-fills fields with currentValues, requires a reason, and posts to
// POST /api/form-engine/responses/[responseId]/amendments.
// Shows an inline confirm step before committing, and a Toast on success.

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Dialog } from 'primereact/dialog';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { Toast } from 'primereact/toast';
import { Message } from 'primereact/message';
import type { FormFieldMeta } from './AmendButton';

export interface AmendDialogProps {
  visible: boolean;
  onHide: () => void;
  responseId: string;
  formFields: FormFieldMeta[];
  currentValues: Record<string, unknown>;
  onSuccess?: () => void;
}

export function AmendDialog({
  visible,
  onHide,
  responseId,
  formFields,
  currentValues,
  onSuccess,
}: AmendDialogProps) {
  const t = useTranslations('formEngine.amendments');
  const toast = useRef<Toast>(null);

  const [values, setValues] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const f of formFields) {
      const v = currentValues[f.name];
      init[f.name] = v != null ? String(v) : '';
    }
    return init;
  });
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);

  function resetState() {
    const init: Record<string, string> = {};
    for (const f of formFields) {
      const v = currentValues[f.name];
      init[f.name] = v != null ? String(v) : '';
    }
    setValues(init);
    setReason('');
    setSaving(false);
    setConfirming(false);
  }

  function handleHide() {
    resetState();
    onHide();
  }

  async function doSave() {
    setSaving(true);
    try {
      const newValues: Record<string, unknown> = {};
      for (const f of formFields) {
        newValues[f.name] = values[f.name] ?? '';
      }
      const res = await fetch(
        `/api/form-engine/responses/${responseId}/amendments`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ newValues, reason: reason || undefined }),
        },
      );
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: { code?: string } } | null;
        const msg = data?.error?.code ?? res.statusText;
        toast.current?.show({ severity: 'error', summary: msg, life: 4000 });
        setConfirming(false);
        return;
      }
      toast.current?.show({ severity: 'success', summary: t('success'), life: 3000 });
      onSuccess?.();
    } catch {
      toast.current?.show({ severity: 'error', summary: 'Network error', life: 4000 });
      setConfirming(false);
    } finally {
      setSaving(false);
    }
  }

  const footer = confirming ? (
    <div className="fe-amend-dialog-footer">
      <Button
        label={t('cancel')}
        icon="pi pi-times"
        severity="secondary"
        onClick={() => setConfirming(false)}
        disabled={saving}
        aria-label={t('cancel')}
      />
      <Button
        label="Yes"
        icon="pi pi-check"
        onClick={() => void doSave()}
        loading={saving}
        disabled={saving}
        aria-label="Yes"
      />
    </div>
  ) : (
    <div className="fe-amend-dialog-footer">
      <Button
        label={t('cancel')}
        icon="pi pi-times"
        severity="secondary"
        onClick={handleHide}
        disabled={saving}
      />
      <Button
        label={t('save')}
        icon="pi pi-check"
        onClick={() => setConfirming(true)}
        loading={saving}
        disabled={saving}
      />
    </div>
  );

  return (
    <>
      <Toast ref={toast} />
      <Dialog
        visible={visible}
        onHide={handleHide}
        header={t('title')}
        footer={footer}
        style={{ width: '34rem', maxWidth: '95vw' }}
        modal
        draggable={false}
        resizable={false}
      >
        {confirming && (
          <Message
            severity="warn"
            text={t('confirmMessage', { version: '?' })}
            className="w-full mb-3"
          />
        )}
        <div className="fe-amend-dialog-body">
          {formFields.map((field) => (
            <div key={field.name} className="fe-amend-field">
              <label htmlFor={`amend-${field.name}`} className="fe-amend-field-label">
                {field.label ?? field.name}
              </label>
              <InputText
                id={`amend-${field.name}`}
                value={values[field.name] ?? ''}
                onChange={(e) =>
                  setValues((prev) => ({ ...prev, [field.name]: e.target.value }))
                }
                className="w-full"
                disabled={confirming}
              />
            </div>
          ))}
          <div className="fe-amend-field">
            <label htmlFor="amend-reason" className="fe-amend-field-label">
              {t('reason')}
            </label>
            <InputTextarea
              id="amend-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t('reasonPlaceholder')}
              rows={3}
              className="w-full"
              autoResize
              disabled={confirming}
            />
          </div>
        </div>
      </Dialog>
    </>
  );
}
