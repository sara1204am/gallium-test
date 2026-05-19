// `<CatalogForm>` — chrome-agnostic catalog *create* form body.
//
// The catalog `[id]` route is a
// tabbed detail surface (items / dependencies / settings / translations), not a
// plain edit form, so it stays a full page. Only the catalog *create* form is
// converted to the modal pattern — this component is create-only.
//
// Owns RHF + Zod + the TanStack Query mutation. Renders ONLY fields + a submit
// row. Hosted by both the `@modal/(.)catalogs/new` interceptor and the
// `catalogs/new` full-page fallback.
'use client';

import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation } from '@tanstack/react-query';
import { createCatalog, type CatalogCreateInput } from '@/lib/api/catalog';
import { ApiError } from '@/lib/api/client';
import { TranslationEditor } from '@/components/catalog/TranslationEditor';

// ─── Schema ───────────────────────────────────────────────────────────────────

const CODE_RE = /^[a-z0-9_-]+$/;

const catalogSchema = z.object({
  code: z.string().trim().min(1).max(100).regex(CODE_RE),
  officeId: z.string().max(50),
});

type CatalogFields = z.infer<typeof catalogSchema>;

// ─── Props ────────────────────────────────────────────────────────────────────

export interface CatalogFormProps {
  /** Create-only — kept explicit to match the §3.2 body-component contract. */
  mode: 'create';
  /** Called after a successful create. */
  onDone: () => void;
  /** Expose RHF `formState.isDirty` so the modal can wire the dirty-guard. */
  onDirtyChange?: (dirty: boolean) => void;
}

// ─── Component ────────────────────────────────────────────────────────────────

/**
 * Catalog create form body.
 *
 */
export function CatalogForm({ onDone, onDirtyChange }: CatalogFormProps) {
  const t = useTranslations('catalogs.form');

  const {
    register,
    handleSubmit,
    formState: { errors, isDirty },
    getValues,
  } = useForm<CatalogFields>({
    resolver: zodResolver(catalogSchema),
    defaultValues: { code: '', officeId: '' },
  });

  // `TranslationEditor` owns its own translation state; mirror it into a ref so
  // the mutation can read the latest value without re-rendering the form.
  const translationsRef = useRef<{
    name?: Record<string, string>;
    description?: Record<string, string>;
  }>({});

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  const mutation = useMutation({
    mutationFn: (data: CatalogFields) => {
      const payload: CatalogCreateInput = {
        code: data.code,
        nameTranslations: translationsRef.current.name,
        descriptionTranslations: translationsRef.current.description,
        officeId: data.officeId || undefined,
      };
      return createCatalog(payload);
    },
    onSuccess: () => onDone(),
  });

  function onSubmit(data: CatalogFields) {
    mutation.mutate(data);
  }

  const saving = mutation.isPending;
  const apiError = mutation.isError ? formatError(mutation.error, t) : null;

  return (
    <form onSubmit={handleSubmit(() => onSubmit(getValues()))} style={S.form} noValidate>
      <fieldset style={S.fieldset}>
        <legend style={S.legend}>{t('identityGroup')}</legend>
        <label style={S.field}>
          <span style={S.label}>{t('fields.code')} *</span>
          <input
            {...register('code')}
            style={{ ...S.input, ...(errors.code ? S.inputError : {}) }}
            maxLength={100}
            placeholder={t('fields.codePlaceholder')}
          />
          <span style={S.hint}>{t('fields.codeHint')}</span>
          {errors.code && <span style={S.errMsg}>{t('errors.code')}</span>}
        </label>

        <TranslationEditor
          field="name"
          label={t('fields.name')}
          defaultSourceLang="es"
          onChange={(value) => {
            translationsRef.current.name = value;
          }}
          maxLength={255}
        />

        <TranslationEditor
          field="description"
          label={t('fields.description')}
          defaultSourceLang="es"
          onChange={(value) => {
            translationsRef.current.description = value;
          }}
          maxLength={5000}
          multiline
        />
      </fieldset>

      <fieldset style={S.fieldset}>
        <legend style={S.legend}>{t('scopeGroup')}</legend>
        <label style={S.field}>
          <span style={S.label}>{t('fields.officeId')}</span>
          <input {...register('officeId')} style={S.input} maxLength={50} />
          <span style={S.hint}>{t('fields.officeIdHint')}</span>
        </label>
      </fieldset>

      <div style={S.infoBox}>{t('infoText')}</div>

      {apiError && <div style={S.apiError}>{apiError}</div>}

      <div style={S.actions}>
        <button type="submit" style={S.primary} disabled={saving}>
          {saving ? t('actions.creating') : t('actions.create')}
        </button>
      </div>
    </form>
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatError(e: unknown, t: (k: string) => string): string {
  if (e instanceof ApiError) {
    if (e.status === 403) return t('errors.forbidden');
    if (e.code === 'catalog_code_taken') return t('errors.codeTaken');
    if (e.code === 'invalid') return t('errors.invalid');
  }
  return t('errors.generic');
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const S: Record<string, React.CSSProperties> = {
  form: { display: 'flex', flexDirection: 'column', gap: 20 },
  fieldset: { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 14 },
  legend: { padding: '0 6px', fontSize: 13, fontWeight: 600, color: 'var(--color-muted)' },
  field: { display: 'flex', flexDirection: 'column', gap: 4 },
  label: { fontSize: 13, color: 'var(--color-muted)' },
  hint: { fontSize: 12, color: 'var(--color-muted)' },
  input: { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '8px 10px', fontSize: 14, width: '100%', boxSizing: 'border-box' },
  inputError: { borderColor: 'var(--color-danger, #dc2626)' },
  errMsg: { fontSize: 12, color: 'var(--color-danger, #dc2626)' },
  apiError: { color: 'var(--color-danger, #dc2626)', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius)', padding: '8px 10px' },
  infoBox: { background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 'var(--radius)', padding: '10px 14px', fontSize: 13, color: '#1e40af' },
  actions: { display: 'flex', gap: 8, justifyContent: 'flex-end', paddingTop: 4 },
  primary: { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '8px 14px', fontSize: 14, fontWeight: 500, cursor: 'pointer' },
};
