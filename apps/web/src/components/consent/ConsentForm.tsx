'use client';

import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation } from '@tanstack/react-query';
import { createConsentAgreement } from '@/lib/api/consent';
import { ApiError } from '@/lib/api/client';

// ─── Schema ───────────────────────────────────────────────────────────────────

const consentSchema = z.object({
  versionId: z.string().min(1).max(50),
});

type ConsentFields = z.infer<typeof consentSchema>;

// ─── Props ────────────────────────────────────────────────────────────────────

export interface ConsentFormProps {
  /** Called after a successful create. */
  onDone: () => void;
  /** Expose isDirty so the modal can wire the dirty-guard. */
  onDirtyChange?: (dirty: boolean) => void;
}

// ─── Component ────────────────────────────────────────────────────────────────

/**
 * Chrome-agnostic consent agreement create form body.
 * Renders only fields + submit row — no page header, no dialog chrome.
 * Used by both the `@modal` interceptor and the full-page fallback.
 *
 */
export function ConsentForm({ onDone, onDirtyChange }: ConsentFormProps) {
  const t = useTranslations('admin.consent');

  const {
    register,
    handleSubmit,
    formState: { errors, isDirty },
  } = useForm<ConsentFields>({
    resolver: zodResolver(consentSchema),
  });

  // Propagate dirty state upward if parent needs it (for the modal dirty-guard).
  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  const mutation = useMutation({
    mutationFn: (data: ConsentFields) => createConsentAgreement({ versionId: data.versionId }),
    onSuccess: () => onDone(),
  });

  function onSubmit(data: ConsentFields) {
    mutation.mutate(data);
  }

  const saving = mutation.isPending;
  const apiError = mutation.isError
    ? mutation.error instanceof ApiError
      ? `Error: ${mutation.error.code} (${mutation.error.status})`
      : 'Failed.'
    : null;

  return (
    <form onSubmit={handleSubmit(onSubmit)} style={S.form}>
      <fieldset style={S.fieldset}>
        <legend style={S.legend}>{t('form.agreementGroup')}</legend>
        <label style={S.field}>
          <span style={S.label}>{t('form.versionIdField')}</span>
          <input
            {...register('versionId')}
            style={{ ...S.input, ...(errors.versionId ? S.inputError : {}) }}
            maxLength={50}
            placeholder={t('form.versionIdPlaceholder')}
          />
          {errors.versionId && <span style={S.errMsg}>{errors.versionId.message}</span>}
        </label>
      </fieldset>

      <div style={S.infoBox}>{t('form.infoText')}</div>

      {apiError && <div style={S.apiError}>{apiError}</div>}

      <div style={S.actions}>
        <button type="submit" style={S.primary} disabled={saving}>
          {saving ? t('form.creating') : t('form.createAgreement')}
        </button>
      </div>
    </form>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const S: Record<string, React.CSSProperties> = {
  form:       { display: 'flex', flexDirection: 'column', gap: 20 },
  fieldset:   { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 14 },
  legend:     { padding: '0 6px', fontSize: 13, fontWeight: 600, color: 'var(--color-muted)' },
  field:      { display: 'flex', flexDirection: 'column', gap: 4 },
  label:      { fontSize: 13, color: 'var(--color-muted)' },
  input:      { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '8px 10px', fontSize: 14, width: '100%', boxSizing: 'border-box' },
  inputError: { borderColor: 'var(--color-danger, #dc2626)' },
  errMsg:     { fontSize: 12, color: 'var(--color-danger, #dc2626)' },
  infoBox:    { background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 'var(--radius)', padding: '10px 14px', fontSize: 13, color: '#1e40af' },
  apiError:   { color: 'var(--color-danger, #dc2626)', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius)', padding: '8px 10px' },
  actions:    { display: 'flex', gap: 8, justifyContent: 'flex-end', paddingTop: 4 },
  primary:    { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '8px 14px', fontSize: 14, fontWeight: 500, cursor: 'pointer' },
};
