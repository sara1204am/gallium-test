'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { Button } from 'primereact/button';
import { ApiError } from '@/lib/api/client';
import { listForms, type FormSummary } from '@/lib/api/forms';

export function FormsListClient() {
  const t = useTranslations('dashboardPages');

  const { data: forms, isLoading, error } = useQuery<FormSummary[], Error>({
    queryKey: ['forms-list'],
    queryFn: () => listForms().then((r) => r.items),
  });

  if (error) {
    return (
      <p className="forms-rt-muted" role="alert">
        {error instanceof ApiError ? t('forms.error') : error.message}
      </p>
    );
  }
  if (isLoading || !forms) {
    return <p className="forms-rt-muted">{t('forms.loading')}</p>;
  }
  if (forms.length === 0) {
    return (
      <div className="forms-rt-empty">
        <i className="pi pi-file-edit" aria-hidden />
        <p>{t('forms.empty')}</p>
      </div>
    );
  }

  return (
    <ul className="forms-rt-grid">
      {forms.map((f) => (
        <li key={f.id} className="forms-rt-card">
          <div className="forms-rt-card-head">
            <span className="forms-rt-card-icon" aria-hidden>
              <i className="pi pi-file-edit" />
            </span>
            <div className="forms-rt-card-titlewrap">
              <Link href={`/forms/${f.id}`} className="forms-rt-card-title">
                {f.name}
              </Link>
              {f.description && <p className="forms-rt-card-desc">{f.description}</p>}
            </div>
          </div>
          <div className="forms-rt-card-meta">
            <span>{t('forms.versionLabel', { version: f.version })}</span>
            <span aria-hidden>·</span>
            <span>/{f.slug}</span>
          </div>
          <div className="forms-rt-card-actions">
            <Link href={`/forms/${f.id}`}>
              <Button
                label={t('forms.actions.fill')}
                icon="pi pi-pencil"
                size="small"
              />
            </Link>
            <Link href={`/forms/${f.id}/responses`}>
              <Button
                label={t('forms.actions.responses')}
                icon="pi pi-list"
                size="small"
                outlined
              />
            </Link>
          </div>
        </li>
      ))}
    </ul>
  );
}
