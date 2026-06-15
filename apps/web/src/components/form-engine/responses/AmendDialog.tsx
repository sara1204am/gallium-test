'use client';

// Form Engine — AmendDialog.
//
// Modal dialog for amending a submitted form response. Pre-fills fields with
// currentValues, requires a reason, and creates the amendment via a TanStack
// Query mutation (POST /responses/[responseId]/amendments). On success it
// invalidates the response's amendment-timeline query so the timeline refetches,
// shows a Toast, and closes. An inline confirm step gates the commit; the API
// error message is surfaced (not swallowed).

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AppDialog } from '@/components/ui/AppDialog';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { useToast } from '@/context/ToastContext';
import { Message } from 'primereact/message';
import { ApiError } from '@/lib/api/client';
import { createResponseAmendment } from '@/lib/api/form-engine';
import type { FormFieldMeta } from './AmendButton';
import { amendmentsQueryKey } from './AmendmentTimeline';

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
  const toast = useToast();
  const queryClient = useQueryClient();

  const initialValues = (): Record<string, string> => {
    const init: Record<string, string> = {};
    for (const f of formFields) {
      const v = currentValues[f.name];
      init[f.name] = v != null ? String(v) : '';
    }
    return init;
  };

  const [values, setValues] = useState<Record<string, string>>(initialValues);
  const [reason, setReason] = useState('');
  const [confirming, setConfirming] = useState(false);

  const mutation = useMutation({
    mutationFn: () => {
      const newValues: Record<string, unknown> = {};
      for (const f of formFields) {
        newValues[f.name] = values[f.name] ?? '';
      }
      return createResponseAmendment(responseId, {
        newValues,
        reason: reason || undefined,
      });
    },
    onSuccess: async () => {
      toast.success('', t('success'));
      await queryClient.invalidateQueries({
        queryKey: amendmentsQueryKey(responseId),
      });
      onSuccess?.();
    },
    onError: (err: unknown) => {
      const msg = err instanceof ApiError ? err.code : t('loadError');
      toast.error('', msg);
      setConfirming(false);
    },
  });

  const saving = mutation.isPending;

  function resetState() {
    setValues(initialValues());
    setReason('');
    setConfirming(false);
    mutation.reset();
  }

  function handleHide() {
    resetState();
    onHide();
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
        label={t('confirmYes')}
        icon="pi pi-check"
        onClick={() => mutation.mutate()}
        loading={saving}
        disabled={saving}
        aria-label={t('confirmYes')}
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
    <AppDialog
        visible={visible}
        onHide={handleHide}
        header={t('title')}
        footer={footer}
        style={{ width: '34rem', maxWidth: '95vw' }}
        modal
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
      </AppDialog>
  );
}
