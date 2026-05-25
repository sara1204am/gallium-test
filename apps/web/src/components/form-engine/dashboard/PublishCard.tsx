'use client';

// Form Engine — Dashboard / Block C (spec §4): publish to runtime.
//
// H3 + description + a primary "Publish to runtime" button (pi pi-cloud-upload)
// that calls `usePublishPackage()` (the active component). Shows a loading
// state on the button and reports success/error via a PrimeReact Toast (the ref
// is owned by the Dashboard root so a single toast container serves the screen).
// On success it also renders an inline summary of what was applied.

import { useState, type RefObject } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import type { Toast } from 'primereact/toast';
import { usePublishPackage } from '../hooks/useFormEngine';

export interface PublishCardProps {
  toastRef: RefObject<Toast | null>;
}

export function PublishCard({ toastRef }: PublishCardProps) {
  const t = useTranslations('formEngine.dashboard');
  const publish = usePublishPackage();
  const [summary, setSummary] = useState<string | null>(null);

  function handlePublish() {
    setSummary(null);
    publish.mutate(undefined, {
      onSuccess: (result) => {
        const detail = t('publishSuccessSummary', {
          version: result.packageVersion,
          forms: result.formsApplied,
          services: result.servicesApplied,
          catalogs: result.catalogsApplied,
          translations: result.translationsWritten,
        });
        setSummary(detail);
        toastRef.current?.show({
          severity: 'success',
          summary: t('publishSuccessTitle'),
          detail,
          life: 4000,
        });
      },
      onError: (err) => {
        toastRef.current?.show({
          severity: 'error',
          summary: t('publishErrorTitle'),
          detail: err instanceof Error ? err.message : t('publishErrorGeneric'),
          life: 5000,
        });
      },
    });
  }

  return (
    <section className="fe-card fe-dash-publish">
      <div className="fe-dash-publish-main">
        <h3 className="fe-dash-publish-heading">{t('publishHeading')}</h3>
        <p className="fe-dash-publish-desc">{t('publishDescription')}</p>
        {summary && <p className="fe-dash-publish-summary">{summary}</p>}
      </div>
      <div className="fe-dash-publish-actions">
        <Button
          icon="pi pi-cloud-upload"
          label={publish.isPending ? t('publishing') : t('publishButton')}
          onClick={handlePublish}
          loading={publish.isPending}
          disabled={publish.isPending}
        />
      </div>
    </section>
  );
}
