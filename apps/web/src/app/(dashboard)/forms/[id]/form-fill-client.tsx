'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { Message } from 'primereact/message';
import { Button } from 'primereact/button';
import { ApiError } from '@/lib/api/client';
import {
  resolveForm,
  getDraft,
  submitForm,
  type ResolverPayload,
  type DraftPayload,
} from '@/lib/api/forms';
import { Ga10FormsRenderer } from '@/components/forms';
import type { CatalogOption } from '@/components/forms';

interface ResolvedForm {
  resolved: ResolverPayload;
  draft: DraftPayload;
}

export function FormFillClient({ id }: { id: string }) {
  const t = useTranslations('dashboardPages');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittedAt, setSubmittedAt] = useState<string | null>(null);

  const { data, isLoading, error: fetchError } = useQuery<ResolvedForm, Error>({
    queryKey: ['form-resolve', id],
    queryFn: async () => {
      const [resolved, draft] = await Promise.all([
        resolveForm(id),
        // A missing-draft fetch must not block rendering.
        getDraft(id).catch(
          () => ({ id: null, values: null, savedAt: null }) as DraftPayload,
        ),
      ]);
      return { resolved, draft };
    },
  });

  async function onSubmit(values: Record<string, unknown>) {
    setSubmitting(true);
    setSubmitError(null);
    try {
      const r = await submitForm({ formId: id, values });
      setSubmittedAt(r.submittedAt);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'invalid') {
        setSubmitError(t('forms.fill.errorInvalid'));
      } else if (e instanceof ApiError && e.code === 'form_not_found') {
        setSubmitError(t('forms.fill.notFound'));
      } else {
        setSubmitError(t('forms.fill.errorGeneric'));
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (fetchError && !data) {
    const code = fetchError instanceof ApiError ? fetchError.code : null;
    const msg =
      code === 'form_not_found'
        ? t('forms.fill.notFound')
        : t('forms.fill.errorGeneric');
    return (
      <Message severity="error" text={msg} style={{ inlineSize: '100%' }} />
    );
  }
  if (isLoading || !data) {
    return <p className="forms-rt-muted">{t('forms.fill.loading')}</p>;
  }

  const { resolved, draft } = data;

  if (submittedAt) {
    return (
      <div className="forms-rt-success">
        <h1 className="forms-rt-fill-title">{t('forms.fill.successTitle')}</h1>
        <p className="forms-rt-muted">
          {t('forms.fill.successRecorded', {
            time: new Date(submittedAt).toLocaleString(),
          })}
        </p>
        <div className="forms-rt-success-actions">
          <Link href="/forms">
            <Button
              label={t('forms.fill.backToForms')}
              icon="pi pi-arrow-left"
              size="small"
              text
            />
          </Link>
          <Link href={`/forms/${id}/responses`}>
            <Button
              label={t('forms.fill.viewResponses')}
              icon="pi pi-list"
              size="small"
              text
            />
          </Link>
        </div>
      </div>
    );
  }

  // The resolver schema is the published title; the i18n bundle carries the
  // localized name. We surface the slug-derived display name via the schema.
  const initialValues =
    (draft.values as Record<string, unknown> | null) ??
    resolved.initialValues ??
    undefined;

  return (
    <div className="forms-rt-panel">
      {submitError && (
        <Message
          severity="error"
          text={submitError}
          style={{ inlineSize: '100%', marginBlockEnd: 16 }}
        />
      )}
      <Ga10FormsRenderer
        fields={resolved.schema}
        catalogs={resolved.catalogs as Record<string, CatalogOption[]>}
        initialValues={initialValues}
        onSubmit={onSubmit}
        submitting={submitting}
        formKey={`form:${id}`}
      />
    </div>
  );
}
