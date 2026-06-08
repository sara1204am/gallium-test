// `<BeneficiaryForm>` — chrome-agnostic beneficiary add/edit form body.
//
// Owns RHF + Zod + the TanStack Query
// mutation + validation. Renders ONLY fields + a submit row — no page header,
// no dialog header. Hosted by both the `@modal/(.)beneficiaries/…` interceptor
// and the full-page fallbacks.
'use client';

import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  createBeneficiary,
  updateBeneficiary,
  getBeneficiary,
  type BeneficiaryCreateInput,
  type BeneficiaryUpdateInput,
} from '@/lib/api/beneficiary';
import { ApiError } from '@/lib/api/client';

// ─── Schema ───────────────────────────────────────────────────────────────────

const USERNAME_RE = /^[a-zA-Z0-9_.-]+$/;

/**
 * Builds the Zod schema. In `edit` mode the password is optional (blank keeps
 * the current password); in `create` mode it is required.
 */
function buildSchema(mode: 'create' | 'edit') {
  return z.object({
    firstName: z.string().trim().min(1).max(255),
    lastName: z.string().trim().min(1).max(255),
    email: z.string().trim().email().max(254),
    username: z.string().trim().min(3).max(255).regex(USERNAME_RE),
    password:
      mode === 'create'
        ? z.string().min(12)
        : z.string().refine((v) => v === '' || v.length >= 12),
    status: z.enum(['active', 'inactive']),
    genderCt: z.string().max(50),
    gradeLevel: z.string().max(50),
    cityCt: z.string().max(100),
    teacherCt: z.string().max(255),
    birthDate: z.string(),
    photo: z.string().max(2048),
    officeId: z.string().max(50),
  });
}

type BeneficiaryFields = z.infer<ReturnType<typeof buildSchema>>;

const EMPTY: BeneficiaryFields = {
  firstName: '',
  lastName: '',
  email: '',
  username: '',
  password: '',
  status: 'active',
  genderCt: '',
  gradeLevel: '',
  cityCt: '',
  teacherCt: '',
  birthDate: '',
  photo: '',
  officeId: '',
};

// ─── Props ────────────────────────────────────────────────────────────────────

export interface BeneficiaryFormProps {
  /** `create` opens a blank form; `edit` loads the record by `id`. */
  mode: 'create' | 'edit';
  /** Required when `mode === 'edit'`. */
  id?: string;
  /**
   * Create-mode initial values (e.g. from `?firstName=…` query-param prefill
   * driven by the AI assistant). Ignored in edit mode.
   */
  prefill?: Partial<BeneficiaryFields>;
  /** Called after a successful create/update. */
  onDone: () => void;
  /** Expose RHF `formState.isDirty` so the modal can wire the dirty-guard. */
  onDirtyChange?: (dirty: boolean) => void;
}

// ─── Component ────────────────────────────────────────────────────────────────

/**
 * Beneficiary create/edit form body.
 *
 */
export function BeneficiaryForm({ mode, id, prefill, onDone, onDirtyChange }: BeneficiaryFormProps) {
  const t = useTranslations('beneficiaries.form');

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<BeneficiaryFields>({
    resolver: zodResolver(buildSchema(mode)),
    defaultValues: { ...EMPTY, ...(mode === 'create' && prefill ? prefill : {}) },
  });

  // Surface dirty state to the host modal (for the discard-changes guard).
  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  // Edit mode: load the record and seed the form.
  const detailQuery = useQuery({
    queryKey: ['beneficiary', id],
    queryFn: () => getBeneficiary(id as string),
    enabled: mode === 'edit' && Boolean(id),
  });

  useEffect(() => {
    const row = detailQuery.data;
    if (!row) return;
    reset({
      firstName: row.firstName ?? '',
      lastName: row.lastName ?? '',
      email: row.email ?? '',
      username: row.username ?? '',
      password: '',
      status: (row.status as 'active' | 'inactive' | null) ?? 'active',
      genderCt: row.genderCt ?? '',
      gradeLevel: row.gradeLevel ?? '',
      cityCt: row.cityCt ?? '',
      teacherCt: row.teacherCt ?? '',
      birthDate: row.birthDate ? row.birthDate.slice(0, 10) : '',
      photo: row.photo ?? '',
      officeId: row.officeId ?? '',
    });
  }, [detailQuery.data, reset]);

  const mutation = useMutation({
    mutationFn: (data: BeneficiaryFields) => {
      if (mode === 'create') {
        const payload: BeneficiaryCreateInput = {
          firstName: data.firstName,
          lastName: data.lastName,
          email: data.email,
          username: data.username,
          password: data.password,
          genderCt: data.genderCt || undefined,
          gradeLevel: data.gradeLevel || undefined,
          cityCt: data.cityCt || undefined,
          teacherCt: data.teacherCt || undefined,
          birthDate: data.birthDate || undefined,
          photo: data.photo || undefined,
          officeId: data.officeId || undefined,
        };
        return createBeneficiary(payload);
      }
      const payload: BeneficiaryUpdateInput = {
        firstName: data.firstName,
        lastName: data.lastName,
        email: data.email,
        username: data.username,
        password: data.password || undefined,
        status: data.status,
        genderCt: data.genderCt || undefined,
        gradeLevel: data.gradeLevel || undefined,
        cityCt: data.cityCt || undefined,
        teacherCt: data.teacherCt || undefined,
        birthDate: data.birthDate || undefined,
        photo: data.photo || undefined,
        officeId: data.officeId || undefined,
      };
      return updateBeneficiary(id as string, payload);
    },
    onSuccess: () => onDone(),
  });

  function onSubmit(data: BeneficiaryFields) {
    mutation.mutate(data);
  }

  const saving = mutation.isPending;
  const apiError = mutation.isError ? formatError(mutation.error, t) : null;

  if (mode === 'edit' && detailQuery.isLoading) {
    return <p style={S.muted}>{t('actions.saving')}</p>;
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} style={S.form} noValidate>
      <fieldset style={S.fieldset}>
        <legend style={S.legend}>{t('identityGroup')}</legend>
        <div style={S.row}>
          <label style={S.field}>
            <span style={S.label}>{t('fields.firstName')} *</span>
            <input
              {...register('firstName')}
              style={{ ...S.input, ...(errors.firstName ? S.inputError : {}) }}
              maxLength={255}
            />
            {errors.firstName && <span style={S.errMsg}>{t('errors.required')}</span>}
          </label>
          <label style={S.field}>
            <span style={S.label}>{t('fields.lastName')} *</span>
            <input
              {...register('lastName')}
              style={{ ...S.input, ...(errors.lastName ? S.inputError : {}) }}
              maxLength={255}
            />
            {errors.lastName && <span style={S.errMsg}>{t('errors.required')}</span>}
          </label>
        </div>
        <div style={S.row}>
          <label style={S.field}>
            <span style={S.label}>{t('fields.email')} *</span>
            <input
              {...register('email')}
              type="email"
              style={{ ...S.input, ...(errors.email ? S.inputError : {}) }}
              maxLength={254}
            />
            {errors.email && <span style={S.errMsg}>{t('errors.email')}</span>}
          </label>
          <label style={S.field}>
            <span style={S.label}>{t('fields.username')} *</span>
            <input
              {...register('username')}
              style={{ ...S.input, ...(errors.username ? S.inputError : {}) }}
              maxLength={255}
            />
            {errors.username && <span style={S.errMsg}>{t('errors.username')}</span>}
          </label>
        </div>
        <label style={S.field}>
          <span style={S.label}>
            {t('fields.password')}
            {mode === 'create' ? ' *' : ''}
          </span>
          <input
            {...register('password')}
            type="password"
            autoComplete="new-password"
            style={{ ...S.input, ...(errors.password ? S.inputError : {}) }}
          />
          <span style={S.hint}>
            {mode === 'create' ? t('fields.passwordHint') : t('fields.passwordEditHint')}
          </span>
          {errors.password && <span style={S.errMsg}>{t('errors.passwordMin')}</span>}
        </label>
        {mode === 'edit' && (
          <label style={S.field}>
            <span style={S.label}>{t('fields.status')}</span>
            <select {...register('status')} style={S.input}>
              <option value="active">{t('status.active')}</option>
              <option value="inactive">{t('status.inactive')}</option>
            </select>
          </label>
        )}
      </fieldset>

      <fieldset style={S.fieldset}>
        <legend style={S.legend}>{t('profileGroup')}</legend>
        <div style={S.row}>
          <label style={S.field}>
            <span style={S.label}>{t('fields.gender')}</span>
            <input {...register('genderCt')} style={S.input} maxLength={50} />
          </label>
          <label style={S.field}>
            <span style={S.label}>{t('fields.gradeLevel')}</span>
            <input {...register('gradeLevel')} style={S.input} maxLength={50} />
          </label>
        </div>
        <div style={S.row}>
          <label style={S.field}>
            <span style={S.label}>{t('fields.city')}</span>
            <input {...register('cityCt')} style={S.input} maxLength={100} />
          </label>
          <label style={S.field}>
            <span style={S.label}>{t('fields.teacher')}</span>
            <input {...register('teacherCt')} style={S.input} maxLength={255} />
          </label>
        </div>
        <div style={S.row}>
          <label style={S.field}>
            <span style={S.label}>{t('fields.birthDate')}</span>
            <input {...register('birthDate')} type="date" style={S.input} />
          </label>
          <label style={S.field}>
            <span style={S.label}>{t('fields.officeId')}</span>
            <input
              {...register('officeId')}
              style={S.input}
              maxLength={50}
              placeholder={t('fields.officeIdPlaceholder')}
            />
          </label>
        </div>
        <label style={S.field}>
          <span style={S.label}>{t('fields.photo')}</span>
          <input {...register('photo')} type="url" style={S.input} maxLength={2048} placeholder="https://…" />
        </label>
      </fieldset>

      {apiError && <div style={S.apiError}>{apiError}</div>}

      <div style={S.actions}>
        <button type="submit" style={S.primary} disabled={saving}>
          {mode === 'create'
            ? saving
              ? t('actions.creating')
              : t('actions.create')
            : saving
              ? t('actions.saving')
              : t('actions.save')}
        </button>
      </div>
    </form>
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatError(e: unknown, t: (k: string) => string): string {
  if (e instanceof ApiError) {
    if (e.code === 'email_taken') return t('errors.emailTaken');
    if (e.code === 'username_taken') return t('errors.usernameTaken');
    if (e.code === 'invalid') return t('errors.invalid');
  }
  return t('errors.generic');
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const S: Record<string, React.CSSProperties> = {
  form: { display: 'flex', flexDirection: 'column', gap: 20 },
  fieldset: { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 14 },
  legend: { padding: '0 6px', fontSize: 13, fontWeight: 600, color: 'var(--color-muted)' },
  row: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 },
  field: { display: 'flex', flexDirection: 'column', gap: 4 },
  label: { fontSize: 13, color: 'var(--color-muted)' },
  hint: { fontSize: 12, color: 'var(--color-muted)' },
  input: { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '8px 10px', fontSize: 14, width: '100%', boxSizing: 'border-box' },
  inputError: { borderColor: 'var(--color-danger, #dc2626)' },
  errMsg: { fontSize: 12, color: 'var(--color-danger, #dc2626)' },
  apiError: { color: 'var(--color-danger, #dc2626)', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius)', padding: '8px 10px' },
  muted: { color: 'var(--color-muted)', fontSize: 14 },
  actions: { display: 'flex', gap: 8, justifyContent: 'flex-end', paddingTop: 4 },
  primary: { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '8px 14px', fontSize: 14, fontWeight: 500, cursor: 'pointer' },
};
