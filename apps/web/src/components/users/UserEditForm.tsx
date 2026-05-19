'use client';

import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { getAdminUser, updateAdminUser } from '@/lib/api/admin-user';
import { ApiError } from '@/lib/api/client';

// ─── Schema ───────────────────────────────────────────────────────────────────

const userEditSchema = z.object({
  firstName: z.string().max(100).optional(),
  lastName:  z.string().max(100).optional(),
  email:     z.string().email().max(100).optional().or(z.literal('')),
});

type UserEditFields = z.infer<typeof userEditSchema>;

// ─── Props ────────────────────────────────────────────────────────────────────

export interface UserEditFormProps {
  /** ID of the user to edit. */
  id: string;
  /** Called after a successful save. */
  onDone: () => void;
  /** Expose isDirty so the modal can wire the dirty-guard. */
  onDirtyChange?: (dirty: boolean) => void;
}

// ─── Component ────────────────────────────────────────────────────────────────

/**
 * Chrome-agnostic user profile edit form body.
 * Renders only the editable fields + submit row — no page header, no dialog chrome.
 * Used by both the `@modal` interceptor and the full-page fallback.
 *
 */
export function UserEditForm({ id, onDone, onDirtyChange }: UserEditFormProps) {
  const t = useTranslations('admin.users');

  const userQuery = useQuery({
    queryKey: ['admin-user', id],
    queryFn: () => getAdminUser(id),
  });
  const user = userQuery.data;

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<UserEditFields>({
    resolver: zodResolver(userEditSchema),
  });

  // Populate form once user loads.
  useEffect(() => {
    if (user) {
      reset({
        firstName: user.firstName ?? '',
        lastName:  user.lastName ?? '',
        email:     user.email ?? '',
      });
    }
  }, [user, reset]);

  // Propagate dirty state upward if parent needs it (for the modal dirty-guard).
  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  const mutation = useMutation({
    mutationFn: (data: UserEditFields) =>
      updateAdminUser(id, {
        firstName: data.firstName || undefined,
        lastName:  data.lastName || undefined,
        email:     data.email || undefined,
      }),
    onSuccess: () => onDone(),
  });

  function onSubmit(data: UserEditFields) {
    mutation.mutate(data);
  }

  if (userQuery.isLoading) return <p style={S.muted}>{t('loading')}</p>;
  if (userQuery.isError) {
    const err = userQuery.error instanceof ApiError ? userQuery.error.code : (userQuery.error as Error).message;
    return <p style={S.error}>{err}</p>;
  }

  const saving = mutation.isPending;
  const apiError = mutation.isError
    ? mutation.error instanceof ApiError
      ? `Error: ${mutation.error.code} (${mutation.error.status})`
      : (mutation.error as Error).message
    : null;

  return (
    <form onSubmit={handleSubmit(onSubmit)} style={S.form}>
      <fieldset style={S.fieldset}>
        <legend style={S.legend}>{t('identity')}</legend>
        <div style={S.row2}>
          <label style={S.field}>
            <span style={S.label}>{t('firstName')}</span>
            <input
              {...register('firstName')}
              style={{ ...S.input, ...(errors.firstName ? S.inputError : {}) }}
              maxLength={100}
            />
            {errors.firstName && <span style={S.errMsg}>{errors.firstName.message}</span>}
          </label>
          <label style={S.field}>
            <span style={S.label}>{t('lastName')}</span>
            <input
              {...register('lastName')}
              style={{ ...S.input, ...(errors.lastName ? S.inputError : {}) }}
              maxLength={100}
            />
            {errors.lastName && <span style={S.errMsg}>{errors.lastName.message}</span>}
          </label>
        </div>
        <label style={S.field}>
          <span style={S.label}>{t('email')}</span>
          <input
            type="email"
            {...register('email')}
            style={{ ...S.input, ...(errors.email ? S.inputError : {}) }}
            maxLength={100}
          />
          {errors.email && <span style={S.errMsg}>{errors.email.message}</span>}
        </label>
      </fieldset>

      {apiError && <div style={S.apiError}>{apiError}</div>}

      <div style={S.actions}>
        <button type="submit" style={S.primary} disabled={saving || !isDirty}>
          {saving ? t('saving') : t('saveChanges')}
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
  row2:       { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 },
  field:      { display: 'flex', flexDirection: 'column', gap: 4 },
  label:      { fontSize: 13, color: 'var(--color-muted)' },
  input:      { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '8px 10px', fontSize: 14, width: '100%', boxSizing: 'border-box', background: 'var(--color-surface, #fff)' },
  inputError: { borderColor: 'var(--color-danger, #dc2626)' },
  errMsg:     { fontSize: 12, color: 'var(--color-danger, #dc2626)' },
  apiError:   { color: 'var(--color-danger, #dc2626)', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius)', padding: '8px 10px' },
  actions:    { display: 'flex', gap: 8, justifyContent: 'flex-end', paddingTop: 4 },
  primary:    { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '8px 14px', fontSize: 14, fontWeight: 500, cursor: 'pointer' },
  muted:      { color: 'var(--color-muted)', fontSize: 14, margin: 0 },
  error:      { color: 'var(--color-danger, #dc2626)', fontSize: 13, margin: 0 },
};
