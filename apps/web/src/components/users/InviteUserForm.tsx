'use client';

import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { sendInvitation, listRoles } from '@/lib/api/admin-user';
import { ApiError } from '@/lib/api/client';

// ─── Schema ───────────────────────────────────────────────────────────────────

const inviteSchema = z.object({
  email:    z.string().email().max(254),
  roleId:   z.string().optional(),
  officeId: z.string().max(50).optional(),
});

type InviteFields = z.infer<typeof inviteSchema>;

// ─── Props ────────────────────────────────────────────────────────────────────

export interface InviteUserFormProps {
  /** Called after invitation is sent successfully. */
  onDone: () => void;
  /** Expose isDirty so the modal can wire the dirty-guard. */
  onDirtyChange?: (dirty: boolean) => void;
}

// ─── Component ────────────────────────────────────────────────────────────────

/**
 * Chrome-agnostic user invite form body.
 * Renders only fields + submit row — no page header, no dialog chrome.
 * Used by both the `@modal` interceptor and the full-page fallback.
 *
 */
export function InviteUserForm({ onDone, onDirtyChange }: InviteUserFormProps) {
  const t = useTranslations('admin.users');

  const rolesQuery = useQuery({ queryKey: ['roles'], queryFn: listRoles });
  const roles = rolesQuery.data ?? [];

  const {
    register,
    handleSubmit,
    formState: { errors, isDirty },
  } = useForm<InviteFields>({
    resolver: zodResolver(inviteSchema),
  });

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  const mutation = useMutation({
    mutationFn: (data: InviteFields) =>
      sendInvitation({
        email:    data.email,
        roleId:   data.roleId || undefined,
        officeId: data.officeId || undefined,
      }),
    onSuccess: () => onDone(),
  });

  function onSubmit(data: InviteFields) {
    mutation.mutate(data);
  }

  const sending = mutation.isPending;
  const apiError = mutation.isError
    ? mutation.error instanceof ApiError
      ? mutation.error.code === 'email_already_registered'
        ? t('errors.emailAlreadyRegistered')
        : mutation.error.code === 'role_not_found'
          ? t('errors.roleNotFound')
          : `Error: ${mutation.error.code} (${mutation.error.status})`
      : (mutation.error as Error).message
    : null;

  return (
    <form onSubmit={handleSubmit(onSubmit)} style={S.form}>
      <fieldset style={S.fieldset}>
        <legend style={S.legend}>{t('invite.recipientGroup')}</legend>
        <label style={S.field}>
          <span style={S.label}>{t('invite.emailLabel')}</span>
          <input
            type="email"
            {...register('email')}
            style={{ ...S.input, ...(errors.email ? S.inputError : {}) }}
            maxLength={254}
            placeholder="user@example.com"
          />
          {errors.email && <span style={S.errMsg}>{errors.email.message}</span>}
        </label>
      </fieldset>

      <fieldset style={S.fieldset}>
        <legend style={S.legend}>{t('invite.preAssignGroup')}</legend>
        <label style={S.field}>
          <span style={S.label}>{t('invite.roleLabel')}</span>
          <select {...register('roleId')} style={S.input}>
            <option value="">{t('invite.roleNone')}</option>
            {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </label>
        <label style={S.field}>
          <span style={S.label}>{t('invite.officeLabel')}</span>
          <input
            {...register('officeId')}
            style={S.input}
            placeholder={t('invite.officePlaceholder')}
            maxLength={50}
          />
        </label>
      </fieldset>

      <div style={S.infoBox}>{t('invite.infoText')}</div>

      {apiError && <div style={S.apiError}>{apiError}</div>}

      <div style={S.actions}>
        <button type="submit" style={S.primary} disabled={sending}>
          {sending ? t('invite.sending') : t('invite.sendInvitation')}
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
