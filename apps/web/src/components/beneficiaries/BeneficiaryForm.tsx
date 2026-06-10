// `<BeneficiaryForm>` — chrome-agnostic beneficiary add/edit form body.
//
// Owns RHF + Zod + the TanStack Query mutation + validation. Renders ONLY
// fields (+ an inline submit row when NOT hosted by a modal with a static
// footer). Hosted by the `@modal/(.)beneficiaries/…` interceptor and the
// full-page fallbacks.
//
// Field errors follow the zn45-forms pattern: validate on blur/touched, red
// label + red border + an inline message with a short pulse. Server-side
// validation errors are mapped back onto the matching fields; anything not tied
// to a field surfaces as a toast.
'use client';

import { useEffect, useMemo, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useForm, type FieldError, type Path } from 'react-hook-form';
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
import { useToast } from '@/context/ToastContext';
import { useBeneficiaryCatalogs } from './useBeneficiaryCatalogs';

// ─── Schema ───────────────────────────────────────────────────────────────────

const USERNAME_RE = /^[a-zA-Z0-9_.-]+$/;

/**
 * Builds the Zod schema with friendly, translated messages so `errors.x.message`
 * is display-ready (and the same render path shows server-mapped errors). In
 * `edit` mode the password is optional (blank keeps the current one).
 */
function buildSchema(mode: 'create' | 'edit', t: (k: string) => string) {
  const required = t('errors.required');
  return z.object({
    firstName: z.string().trim().min(1, required).max(255),
    lastName: z.string().trim().min(1, required).max(255),
    email: z.string().trim().min(1, required).email(t('errors.email')).max(254),
    username: z.string().trim().min(3, t('errors.usernameMin')).max(255).regex(USERNAME_RE, t('errors.username')),
    password:
      mode === 'create'
        ? z.string().min(12, t('errors.passwordMin'))
        : z.string().refine((v) => v === '' || v.length >= 12, t('errors.passwordMin')),
    status: z.enum(['active', 'inactive']),
    genderCt: z.string().max(50),
    gradeLevel: z.string().max(50),
    cityCt: z.string().max(100),
    teacherCt: z.string().max(255),
    maritalStatusCt: z.string().max(50),
    educationLevelCt: z.string().max(50),
    addressCountryCt: z.string().max(50),
    birthDate: z.string(),
    photo: z.string().max(2048),
    officeId: z.string().max(50),
  });
}

type BeneficiaryFields = z.infer<ReturnType<typeof buildSchema>>;

const FIELD_KEYS: ReadonlySet<string> = new Set([
  'firstName', 'lastName', 'email', 'username', 'password', 'status',
  'genderCt', 'gradeLevel', 'cityCt', 'teacherCt', 'maritalStatusCt', 'educationLevelCt',
  'addressCountryCt', 'birthDate', 'photo', 'officeId',
]);

const EMPTY: BeneficiaryFields = {
  firstName: '', lastName: '', email: '', username: '', password: '', status: 'active',
  genderCt: '', gradeLevel: '', cityCt: '', teacherCt: '', maritalStatusCt: '', educationLevelCt: '',
  addressCountryCt: '', birthDate: '', photo: '', officeId: '',
};

// ─── Props ────────────────────────────────────────────────────────────────────

export interface BeneficiaryFormProps {
  mode: 'create' | 'edit';
  id?: string;
  prefill?: Partial<BeneficiaryFields>;
  onDone: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  /** Reports `mutation.isPending` so a host modal footer can show a spinner. */
  onSavingChange?: (saving: boolean) => void;
  /**
   * When set, the `<form>` gets this id and the in-body action row is hidden —
   * the host (ModalFormShell) renders a static footer whose submit button
   * targets this id. Omit for the full-page fallback (renders its own button).
   */
  formId?: string;
}

// ─── Field wrapper (zn45-forms look) ────────────────────────────────────────────

function inputCls(hasError: boolean): string {
  return [
    'w-full rounded-md border px-3 py-2 text-sm outline-none transition-colors',
    'focus:ring-2 focus:ring-[var(--color-primary)]/30',
    hasError ? 'border-[var(--color-danger)]' : 'border-[var(--color-border)] focus:border-[var(--color-primary)]',
  ].join(' ');
}

function Field({
  label, required, error, htmlFor, hint, children,
}: { label: string; required?: boolean; error?: FieldError; htmlFor?: string; hint?: string; children: ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="flex flex-col gap-1">
      <span className={`text-[13px] ${error ? 'font-medium text-[var(--color-danger)]' : 'text-[var(--color-muted)]'}`}>
        {label}{required ? ' *' : ''}
      </span>
      {children}
      {hint && !error && <span className="text-xs text-[var(--color-muted)]">{hint}</span>}
      {error?.message && (
        <span className="inline-flex items-center gap-1 text-xs text-[var(--color-danger)] motion-safe:animate-[pulse_1s_ease-in-out_3]">
          <i className="pi pi-exclamation-circle text-[11px]" aria-hidden />
          {error.message}
        </span>
      )}
    </label>
  );
}

// ─── Component ──────────────────────────────────────────────────────────────────

export function BeneficiaryForm({ mode, id, prefill, onDone, onDirtyChange, onSavingChange, formId }: BeneficiaryFormProps) {
  const t = useTranslations('beneficiaries.form');
  const toast = useToast();
  const { options: catalogs } = useBeneficiaryCatalogs();
  const schema = useMemo(() => buildSchema(mode, t), [mode, t]);

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isDirty },
  } = useForm<BeneficiaryFields>({
    resolver: zodResolver(schema),
    defaultValues: { ...EMPTY, ...(mode === 'create' && prefill ? prefill : {}) },
    mode: 'onTouched',
    reValidateMode: 'onChange',
  });

  useEffect(() => { onDirtyChange?.(isDirty); }, [isDirty, onDirtyChange]);

  const detailQuery = useQuery({
    queryKey: ['beneficiary', id],
    queryFn: () => getBeneficiary(id as string),
    enabled: mode === 'edit' && Boolean(id),
  });

  useEffect(() => {
    const row = detailQuery.data;
    if (!row) return;
    reset({
      firstName: row.firstName ?? '', lastName: row.lastName ?? '', email: row.email ?? '',
      username: row.username ?? '', password: '',
      status: (row.status as 'active' | 'inactive' | null) ?? 'active',
      genderCt: row.genderCt ?? '', gradeLevel: row.gradeLevel ?? '', cityCt: row.cityCt ?? '',
      teacherCt: row.teacherCt ?? '', maritalStatusCt: row.maritalStatusCt ?? '',
      educationLevelCt: row.educationLevelCt ?? '', addressCountryCt: row.addressCountryCt ?? '',
      birthDate: row.birthDate ? row.birthDate.slice(0, 10) : '',
      photo: row.photo ?? '', officeId: row.officeId ?? '',
    });
  }, [detailQuery.data, reset]);

  const mutation = useMutation({
    mutationFn: (data: BeneficiaryFields) => {
      if (mode === 'create') {
        const payload: BeneficiaryCreateInput = {
          firstName: data.firstName, lastName: data.lastName, email: data.email, username: data.username,
          password: data.password, genderCt: data.genderCt || undefined, gradeLevel: data.gradeLevel || undefined,
          cityCt: data.cityCt || undefined, teacherCt: data.teacherCt || undefined,
          maritalStatusCt: data.maritalStatusCt || undefined, educationLevelCt: data.educationLevelCt || undefined,
          addressCountryCt: data.addressCountryCt || undefined,
          birthDate: data.birthDate || undefined, photo: data.photo || undefined, officeId: data.officeId || undefined,
        };
        return createBeneficiary(payload);
      }
      const payload: BeneficiaryUpdateInput = {
        firstName: data.firstName, lastName: data.lastName, email: data.email, username: data.username,
        password: data.password || undefined, status: data.status, genderCt: data.genderCt || undefined,
        gradeLevel: data.gradeLevel || undefined, cityCt: data.cityCt || undefined, teacherCt: data.teacherCt || undefined,
        maritalStatusCt: data.maritalStatusCt || undefined, educationLevelCt: data.educationLevelCt || undefined,
        addressCountryCt: data.addressCountryCt || undefined,
        birthDate: data.birthDate || undefined, photo: data.photo || undefined, officeId: data.officeId || undefined,
      };
      return updateBeneficiary(id as string, payload);
    },
    onSuccess: () => onDone(),
    onError: (err: unknown) => handleSaveError(err),
  });

  // Map a server error onto fields where possible; anything else → toast.
  function handleSaveError(err: unknown) {
    if (err instanceof ApiError) {
      if (err.code === 'email_taken') { setError('email', { message: t('errors.emailTaken') }); return; }
      if (err.code === 'username_taken') { setError('username', { message: t('errors.usernameTaken') }); return; }
      if (err.code === 'invalid' && err.details && typeof err.details === 'object') {
        const d = err.details as { formErrors?: string[]; fieldErrors?: Record<string, string[]> };
        const toastLines = [...(d.formErrors ?? [])];
        let mappedAny = false;
        for (const [k, msgs] of Object.entries(d.fieldErrors ?? {})) {
          const msg = msgs?.[0] ?? t('errors.invalid');
          if (FIELD_KEYS.has(k)) { setError(k as Path<BeneficiaryFields>, { message: msg }); mappedAny = true; }
          else toastLines.push(`${k}: ${msg}`);
        }
        if (toastLines.length > 0) toast.error(t('errors.invalid'), toastLines.join(' · '));
        else if (!mappedAny) toast.error(t('errors.invalid'));
        return;
      }
    }
    // Not tied to the form (network / 403 / 500 / unknown) → toast.
    toast.error(t('errors.generic'));
  }

  const saving = mutation.isPending;
  useEffect(() => { onSavingChange?.(saving); }, [saving, onSavingChange]);

  if (mode === 'edit' && detailQuery.isLoading) {
    return <p className="text-sm text-[var(--color-muted)]">{t('actions.saving')}</p>;
  }

  return (
    <form id={formId} onSubmit={handleSubmit((d) => mutation.mutate(d))} className="flex flex-col gap-5" noValidate>
      <fieldset className="flex flex-col gap-3.5 rounded-md border border-[var(--color-border)] px-5 py-4">
        <legend className="px-1.5 text-[13px] font-semibold text-[var(--color-muted)]">{t('identityGroup')}</legend>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('fields.firstName')} required error={errors.firstName}>
            <input {...register('firstName')} className={inputCls(!!errors.firstName)} maxLength={255} />
          </Field>
          <Field label={t('fields.lastName')} required error={errors.lastName}>
            <input {...register('lastName')} className={inputCls(!!errors.lastName)} maxLength={255} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('fields.email')} required error={errors.email}>
            <input {...register('email')} type="email" className={inputCls(!!errors.email)} maxLength={254} />
          </Field>
          <Field label={t('fields.username')} required error={errors.username}>
            <input {...register('username')} className={inputCls(!!errors.username)} maxLength={255} />
          </Field>
        </div>
        <Field
          label={t('fields.password')}
          required={mode === 'create'}
          error={errors.password}
          hint={mode === 'create' ? t('fields.passwordHint') : t('fields.passwordEditHint')}
        >
          <input {...register('password')} type="password" autoComplete="new-password" className={inputCls(!!errors.password)} />
        </Field>
        {mode === 'edit' && (
          <Field label={t('fields.status')} error={errors.status}>
            <select {...register('status')} className={inputCls(!!errors.status)}>
              <option value="active">{t('status.active')}</option>
              <option value="inactive">{t('status.inactive')}</option>
            </select>
          </Field>
        )}
      </fieldset>

      <fieldset className="flex flex-col gap-3.5 rounded-md border border-[var(--color-border)] px-5 py-4">
        <legend className="px-1.5 text-[13px] font-semibold text-[var(--color-muted)]">{t('profileGroup')}</legend>

        {/* Gender — radio group from the GENDER catalog. */}
        <Field label={t('fields.gender')} error={errors.genderCt}>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5 pt-1">
            {(catalogs.GENDER ?? []).map((o) => (
              <label key={o.value} className="inline-flex items-center gap-1.5 text-sm">
                <input type="radio" value={o.value} {...register('genderCt')} className="accent-[var(--color-primary)]" />
                {o.label}
              </label>
            ))}
          </div>
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label={t('fields.gradeLevel')} error={errors.gradeLevel}>
            <select {...register('gradeLevel')} className={inputCls(!!errors.gradeLevel)}>
              <option value="">{t('fields.selectPlaceholder')}</option>
              {(catalogs.GRADE_LEVEL ?? []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </Field>
          <Field label={t('fields.city')} error={errors.cityCt}>
            <select {...register('cityCt')} className={inputCls(!!errors.cityCt)}>
              <option value="">{t('fields.selectPlaceholder')}</option>
              {(catalogs.CITY ?? []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label={t('fields.maritalStatus')} error={errors.maritalStatusCt}>
            <select {...register('maritalStatusCt')} className={inputCls(!!errors.maritalStatusCt)}>
              <option value="">{t('fields.selectPlaceholder')}</option>
              {(catalogs.MARITAL_STATUS ?? []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </Field>
          <Field label={t('fields.educationLevel')} error={errors.educationLevelCt}>
            <select {...register('educationLevelCt')} className={inputCls(!!errors.educationLevelCt)}>
              <option value="">{t('fields.selectPlaceholder')}</option>
              {(catalogs.EDUCATION_LEVEL ?? []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label={t('fields.country')} error={errors.addressCountryCt}>
            <select {...register('addressCountryCt')} className={inputCls(!!errors.addressCountryCt)}>
              <option value="">{t('fields.selectPlaceholder')}</option>
              {(catalogs.COUNTRY ?? []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </Field>
          <Field label={t('fields.teacher')} error={errors.teacherCt}>
            <input {...register('teacherCt')} className={inputCls(!!errors.teacherCt)} maxLength={255} />
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label={t('fields.birthDate')} error={errors.birthDate}>
            <input {...register('birthDate')} type="date" className={inputCls(!!errors.birthDate)} />
          </Field>
          <Field label={t('fields.officeId')} error={errors.officeId}>
            <input {...register('officeId')} className={inputCls(!!errors.officeId)} maxLength={50} placeholder={t('fields.officeIdPlaceholder')} />
          </Field>
        </div>
        <Field label={t('fields.photo')} error={errors.photo}>
          <input {...register('photo')} type="url" className={inputCls(!!errors.photo)} maxLength={2048} placeholder="https://…" />
        </Field>
      </fieldset>

      {/* In-body actions only when there is no host footer (full-page fallback). */}
      {!formId && (
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="submit"
            disabled={saving}
            className="rounded-md bg-[var(--color-primary)] px-3.5 py-2 text-sm font-medium text-[var(--color-primary-fg)] disabled:opacity-60"
          >
            {mode === 'create' ? (saving ? t('actions.creating') : t('actions.create')) : saving ? t('actions.saving') : t('actions.save')}
          </button>
        </div>
      )}
    </form>
  );
}
