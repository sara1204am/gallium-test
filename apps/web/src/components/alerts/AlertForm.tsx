'use client';

import { useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation } from '@tanstack/react-query';
import { createAlert, type AlertRecipientInput } from '@/lib/api/alert';
import { ApiError } from '@/lib/api/client';
import { RecipientPicker } from '@/components/alerts/RecipientPicker';
import { useEffect, useState } from 'react';

// ─── Schema ───────────────────────────────────────────────────────────────────

const alertSchema = z.object({
  title:       z.string().min(1).max(100),
  content:     z.string().min(1).max(10000),
  priority:    z.coerce.number().int().min(1).max(3),
  type:        z.coerce.number().int().min(1).max(4),
  scheduledAt: z.string().optional(),
});

type AlertFields = z.infer<typeof alertSchema>;

// ─── Props ────────────────────────────────────────────────────────────────────

export interface AlertFormProps {
  /** Called after a successful create. */
  onDone: () => void;
  /** Expose RHF `formState.isDirty` so the modal can wire the dirty-guard. */
  onDirtyChange?: (dirty: boolean) => void;
}

// ─── Component ────────────────────────────────────────────────────────────────

/**
 * Chrome-agnostic alert create form body.
 * Renders only fields + submit row — no page header, no dialog chrome.
 * Used by both the `@modal` interceptor and the full-page fallback.
 *
 */
export function AlertForm({ onDone, onDirtyChange }: AlertFormProps) {
  const t = useTranslations('admin.alerts');

  const {
    register,
    handleSubmit,
    formState: { errors, isDirty },
  } = useForm<AlertFields>({
    resolver: zodResolver(alertSchema),
    defaultValues: { priority: 1, type: 1 },
  });

  const [recipients, setRecipients] = useState<AlertRecipientInput[]>([]);
  const [recipientError, setRecipientError] = useState<string | null>(null);

  // RecipientPicker holds local (non-RHF) state, so combine it with isDirty.
  const combinedDirty = isDirty || recipients.length > 0;
  useEffect(() => {
    onDirtyChange?.(combinedDirty);
  }, [combinedDirty, onDirtyChange]);

  const mutation = useMutation({
    mutationFn: (data: AlertFields) => {
      return createAlert({
        title:       data.title,
        content:     data.content,
        priority:    data.priority,
        type:        data.type,
        recipients,
        scheduledAt: data.scheduledAt || undefined,
      });
    },
    onSuccess: () => onDone(),
  });

  function onSubmit(data: AlertFields) {
    if (recipients.length === 0) {
      setRecipientError(t('form.recipientRequired'));
      return;
    }
    setRecipientError(null);
    mutation.mutate(data);
  }

  const saving = mutation.isPending;
  const apiError = mutation.isError
    ? mutation.error instanceof ApiError
      ? `Error: ${mutation.error.code} (${mutation.error.status})`
      : t('loading')
    : null;

  return (
    <form onSubmit={handleSubmit(onSubmit)} style={S.form}>
      {/* Content group */}
      <fieldset style={S.fieldset}>
        <legend style={S.legend}>{t('form.contentGroup')}</legend>
        <label style={S.field}>
          <span style={S.label}>{t('form.titleField')}</span>
          <input
            {...register('title')}
            style={{ ...S.input, ...(errors.title ? S.inputError : {}) }}
            maxLength={100}
          />
          {errors.title && <span style={S.errMsg}>{errors.title.message}</span>}
        </label>
        <label style={S.field}>
          <span style={S.label}>{t('form.messageField')}</span>
          <textarea
            {...register('content')}
            style={{ ...S.input, minHeight: 100, resize: 'vertical', ...(errors.content ? S.inputError : {}) }}
            maxLength={10000}
          />
          {errors.content && <span style={S.errMsg}>{errors.content.message}</span>}
        </label>
      </fieldset>

      {/* Classification group */}
      <fieldset style={S.fieldset}>
        <legend style={S.legend}>{t('form.classificationGroup')}</legend>
        <div style={S.row2}>
          <label style={S.field}>
            <span style={S.label}>{t('form.typeField')}</span>
            <select {...register('type')} style={S.input}>
              <option value={1}>{t('types.message')}</option>
              <option value={2}>{t('types.notification')}</option>
              <option value={3}>{t('types.warning')}</option>
              <option value={4}>{t('types.error')}</option>
            </select>
          </label>
          <label style={S.field}>
            <span style={S.label}>{t('form.priorityField')}</span>
            <select {...register('priority')} style={S.input}>
              <option value={1}>{t('priority.low')}</option>
              <option value={2}>{t('priority.medium')}</option>
              <option value={3}>{t('priority.high')}</option>
            </select>
          </label>
        </div>
        <label style={S.field}>
          <span style={S.label}>{t('form.scheduledAt')}</span>
          <input type="datetime-local" {...register('scheduledAt')} style={S.input} />
        </label>
      </fieldset>

      {/* Recipients group */}
      <fieldset style={S.fieldset}>
        <legend style={S.legend}>{t('form.recipientsGroup')}</legend>
        <div style={S.field}>
          <span style={S.label}>{t('form.assignTo')}</span>
          <RecipientPicker
            value={recipients}
            onChange={(next) => { setRecipients(next); setRecipientError(null); }}
            error={recipientError ?? undefined}
          />
        </div>
      </fieldset>

      {apiError && <div style={S.apiError}>{apiError}</div>}

      {/* Submit row */}
      <div style={S.actions}>
        <button type="submit" style={S.primary} disabled={saving || !isDirty && recipients.length === 0}>
          {saving ? t('form.creating') : t('form.createAlert')}
        </button>
      </div>
    </form>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const S: Record<string, React.CSSProperties> = {
  form:     { display: 'flex', flexDirection: 'column', gap: 20 },
  fieldset: { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 14 },
  legend:   { padding: '0 6px', fontSize: 13, fontWeight: 600, color: 'var(--color-muted)' },
  row2:     { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 },
  field:    { display: 'flex', flexDirection: 'column', gap: 4 },
  label:    { fontSize: 13, color: 'var(--color-muted)' },
  input:    { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '8px 10px', fontSize: 14, width: '100%', boxSizing: 'border-box', background: 'var(--color-surface, #fff)' },
  inputError: { borderColor: 'var(--color-danger, #dc2626)' },
  errMsg:   { fontSize: 12, color: 'var(--color-danger, #dc2626)' },
  apiError: { color: 'var(--color-danger, #dc2626)', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius)', padding: '8px 10px' },
  actions:  { display: 'flex', gap: 8, justifyContent: 'flex-end', paddingTop: 4 },
  primary:  { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '8px 14px', fontSize: 14, fontWeight: 500, cursor: 'pointer' },
};
