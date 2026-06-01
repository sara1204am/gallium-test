// `<OfficeForm>` — chrome-agnostic office add/edit form body.
//
// Owns RHF + Zod + the TanStack Query
// mutation + validation. Renders ONLY fields + a submit row — no page header,
// no dialog header. Hosted by both the `@modal/(.)offices/…` interceptor and
// the full-page fallbacks.
'use client';

import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  createOffice,
  updateOffice,
  getOffice,
  type OfficeCreateInput,
  type OfficeUpdateInput,
} from '@/lib/api/office';
import { ApiError } from '@/lib/api/client';

// ─── Schema ───────────────────────────────────────────────────────────────────

const CODE_RE = /^[a-zA-Z0-9_-]+$/;

const officeSchema = z.object({
  code: z.string().trim().min(1).max(50).regex(CODE_RE),
  name: z.string().max(100),
  parentId: z.string().max(50),
  typeId: z.string().max(50),
  icon: z.string().max(50),
  status: z.enum(['active', 'inactive']),
  countryCt: z.string().max(50),
  regionCt: z.string().max(50),
  cityCt: z.string().max(50),
  gpsCoordinates: z.string().max(50),
  address: z.string().max(2000),
  phone: z.string().max(100),
  hours: z.string().max(50),
  notes: z.string().max(10000),
});

type OfficeFields = z.infer<typeof officeSchema>;

function emptyFields(defaultParentId = ''): OfficeFields {
  return {
    code: '',
    name: '',
    parentId: defaultParentId,
    typeId: '',
    icon: '',
    status: 'active',
    countryCt: '',
    regionCt: '',
    cityCt: '',
    gpsCoordinates: '',
    address: '',
    phone: '',
    hours: '',
    notes: '',
  };
}

// ─── Props ────────────────────────────────────────────────────────────────────

export interface OfficeFormProps {
  /** `create` opens a blank form; `edit` loads the record by `id`. */
  mode: 'create' | 'edit';
  /** Required when `mode === 'edit'`. */
  id?: string;
  /** Optional parent-office prefill for "add child" (create mode only). */
  defaultParentId?: string;
  /** Called after a successful create/update. */
  onDone: () => void;
  /** Expose RHF `formState.isDirty` so the modal can wire the dirty-guard. */
  onDirtyChange?: (dirty: boolean) => void;
}

// ─── Component ────────────────────────────────────────────────────────────────

/**
 * Office create/edit form body.
 *
 */
export function OfficeForm({ mode, id, defaultParentId = '', onDone, onDirtyChange }: OfficeFormProps) {
  const t = useTranslations('offices.form');

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<OfficeFields>({
    resolver: zodResolver(officeSchema),
    defaultValues: emptyFields(defaultParentId),
  });

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  // Edit mode: load the record and seed the form.
  const detailQuery = useQuery({
    queryKey: ['office', id],
    queryFn: () => getOffice(id as string),
    enabled: mode === 'edit' && Boolean(id),
  });

  useEffect(() => {
    const row = detailQuery.data;
    if (!row) return;
    reset({
      code: row.code,
      name: row.name ?? '',
      parentId: row.officeDependencyId ?? '',
      typeId: row.typeId ?? '',
      icon: row.icon ?? '',
      status: row.status === false ? 'inactive' : 'active',
      countryCt: row.countryCt ?? '',
      regionCt: row.regionCt ?? '',
      cityCt: row.cityCt ?? '',
      gpsCoordinates: row.gpsCoordinates ?? '',
      address: row.address ?? '',
      phone: row.phone ?? '',
      hours: '', // TODO(phase4): replace with enum dropdown + HoursEditor
      notes: row.notes ?? '',
    });
  }, [detailQuery.data, reset]);

  const mutation = useMutation({
    mutationFn: (data: OfficeFields) => {
      if (mode === 'create') {
        const payload: OfficeCreateInput = {
          code: data.code,
          name: data.name || undefined,
          parentId: data.parentId || undefined,
          // TODO(phase4): replace with enum dropdown + HoursEditor
          typeId: (data.typeId || undefined) as OfficeCreateInput['typeId'],
          icon: data.icon || undefined,
          countryCt: data.countryCt || undefined,
          regionCt: data.regionCt || undefined,
          cityCt: data.cityCt || undefined,
          gpsCoordinates: data.gpsCoordinates || undefined,
          address: data.address || undefined,
          phone: data.phone || undefined,
          // hours omitted until HoursEditor is built (phase4)
          notes: data.notes || undefined,
        };
        return createOffice(payload);
      }
      const payload: OfficeUpdateInput = {
        code: data.code,
        name: data.name || undefined,
        status: data.status === 'active',
        // TODO(phase4): replace with enum dropdown + HoursEditor
        typeId: (data.typeId || undefined) as OfficeUpdateInput['typeId'],
        icon: data.icon || undefined,
        countryCt: data.countryCt || undefined,
        regionCt: data.regionCt || undefined,
        cityCt: data.cityCt || undefined,
        gpsCoordinates: data.gpsCoordinates || undefined,
        address: data.address || undefined,
        phone: data.phone || undefined,
        // hours omitted until HoursEditor is built (phase4)
        notes: data.notes || undefined,
      };
      return updateOffice(id as string, payload);
    },
    onSuccess: () => onDone(),
  });

  function onSubmit(data: OfficeFields) {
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
            <span style={S.label}>{t('fields.code')} *</span>
            <input
              {...register('code')}
              style={{ ...S.input, ...(errors.code ? S.inputError : {}) }}
              maxLength={50}
            />
            <span style={S.hint}>{t('fields.codeHint')}</span>
            {errors.code && <span style={S.errMsg}>{t('errors.code')}</span>}
          </label>
          <label style={S.field}>
            <span style={S.label}>{t('fields.name')}</span>
            <input {...register('name')} style={S.input} maxLength={100} />
          </label>
        </div>
        {mode === 'create' && (
          <div style={S.row}>
            <label style={S.field}>
              <span style={S.label}>{t('fields.parentId')}</span>
              <input
                {...register('parentId')}
                style={S.input}
                maxLength={50}
                placeholder={t('fields.parentIdPlaceholder')}
              />
            </label>
            <label style={S.field}>
              <span style={S.label}>{t('fields.typeId')}</span>
              <input {...register('typeId')} style={S.input} maxLength={50} />
            </label>
          </div>
        )}
        {mode === 'edit' && (
          <div style={S.row}>
            <label style={S.field}>
              <span style={S.label}>{t('fields.typeId')}</span>
              <input {...register('typeId')} style={S.input} maxLength={50} />
            </label>
            <label style={S.field}>
              <span style={S.label}>{t('fields.status')}</span>
              <select {...register('status')} style={S.input}>
                <option value="active">{t('status.active')}</option>
                <option value="inactive">{t('status.inactive')}</option>
              </select>
            </label>
          </div>
        )}
        <label style={S.field}>
          <span style={S.label}>{t('fields.icon')}</span>
          <input {...register('icon')} style={S.input} maxLength={50} placeholder={t('fields.iconPlaceholder')} />
        </label>
      </fieldset>

      <fieldset style={S.fieldset}>
        <legend style={S.legend}>{t('locationGroup')}</legend>
        <div style={S.row}>
          <label style={S.field}>
            <span style={S.label}>{t('fields.country')}</span>
            <input {...register('countryCt')} style={S.input} maxLength={50} />
          </label>
          <label style={S.field}>
            <span style={S.label}>{t('fields.region')}</span>
            <input {...register('regionCt')} style={S.input} maxLength={50} />
          </label>
        </div>
        <div style={S.row}>
          <label style={S.field}>
            <span style={S.label}>{t('fields.city')}</span>
            <input {...register('cityCt')} style={S.input} maxLength={50} />
          </label>
          <label style={S.field}>
            <span style={S.label}>{t('fields.gps')}</span>
            <input
              {...register('gpsCoordinates')}
              style={S.input}
              maxLength={50}
              placeholder={t('fields.gpsPlaceholder')}
            />
          </label>
        </div>
        <label style={S.field}>
          <span style={S.label}>{t('fields.address')}</span>
          <textarea
            {...register('address')}
            style={{ ...S.input, resize: 'vertical', minHeight: 60 }}
            maxLength={2000}
          />
        </label>
      </fieldset>

      <fieldset style={S.fieldset}>
        <legend style={S.legend}>{t('contactGroup')}</legend>
        <div style={S.row}>
          <label style={S.field}>
            <span style={S.label}>{t('fields.phone')}</span>
            <input {...register('phone')} style={S.input} maxLength={100} />
          </label>
          <label style={S.field}>
            <span style={S.label}>{t('fields.hours')}</span>
            <input
              {...register('hours')}
              style={S.input}
              maxLength={50}
              placeholder={t('fields.hoursPlaceholder')}
            />
          </label>
        </div>
        <label style={S.field}>
          <span style={S.label}>{t('fields.notes')}</span>
          <textarea
            {...register('notes')}
            style={{ ...S.input, resize: 'vertical', minHeight: 60 }}
            maxLength={10000}
          />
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
    if (e.code === 'code_taken') return t('errors.codeTaken');
    if (e.code === 'parent_not_found') return t('errors.parentNotFound');
    if (e.status === 403) return t('errors.forbidden');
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
