'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { ApiError } from '@/lib/api/client';
import { getForm, submitResponse, type FormDetail } from '@/lib/api/forms';
import { FormRenderer } from '@/components/FormRenderer';

export function FormFillClient({ id }: { id: string }) {
  const t = useTranslations('dashboardPages');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittedAt, setSubmittedAt] = useState<string | null>(null);

  const { data: form, isLoading, error: fetchError } = useQuery<FormDetail, Error>({
    queryKey: ['form', id],
    queryFn: () => getForm(id),
  });

  async function onSubmit(values: Record<string, unknown>) {
    setSubmitting(true);
    setSubmitError(null);
    try {
      const r = await submitResponse(id, values);
      setSubmittedAt(r.submittedAt);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'invalid') {
        setSubmitError(t('forms.fill.errorInvalid'));
      } else {
        setSubmitError(e instanceof ApiError ? `Error: ${e.code}` : (e as Error).message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (fetchError && !form) return <p style={styles.error}>{fetchError instanceof ApiError ? `Error: ${fetchError.code}` : fetchError.message}</p>;
  if (isLoading || !form) return <p style={styles.muted}>{t('forms.loading')}</p>;

  if (submittedAt) {
    return (
      <div style={styles.success}>
        <h1 style={styles.title}>{t('forms.fill.successTitle')}</h1>
        <p style={styles.muted}>{t('forms.fill.successRecorded', { time: new Date(submittedAt).toLocaleString() })}</p>
        <p style={styles.muted}>
          <Link href="/forms">{t('forms.fill.backToForms')}</Link> ·{' '}
          <Link href={`/forms/${id}/responses`}>{t('forms.fill.viewResponses')}</Link>
        </p>
      </div>
    );
  }

  return (
    <>
      <h1 style={styles.title}>{form.name}</h1>
      {form.description && <p style={styles.muted}>{form.description}</p>}
      <hr style={styles.hr} />
      {submitError && <div style={styles.error}>{submitError}</div>}
      <FormRenderer fields={form.fields} onSubmit={onSubmit} submitting={submitting} />
    </>
  );
}

const styles: Record<string, React.CSSProperties> = {
  title: { margin: 0, fontSize: 22, fontWeight: 600 },
  muted: { color: 'var(--color-muted)', fontSize: 14, margin: '8px 0' },
  hr: { border: 0, borderTop: '1px solid var(--color-border)', margin: '16px 0' },
  error: { color: 'var(--color-danger)', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius)', padding: '8px 10px' },
  success: {
    padding: 24,
    border: '1px solid #a7f3d0',
    background: '#ecfdf5',
    borderRadius: 'var(--radius)',
  },
};
