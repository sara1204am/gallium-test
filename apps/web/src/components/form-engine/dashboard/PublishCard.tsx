'use client';

// Form Engine — Dashboard / Block D: publish to runtime.
//
// Faithful port of the prototype's publish card (tmp/form_engine/src/app.jsx): a
// soft accent→pink gradient surface with a white cloud-upload tile, the heading +
// description, and a large primary "Publish to runtime" button. The button calls
// `usePublishPackage()` (the active component) and reports the outcome via the
// shared Dashboard Toast; on success it also renders an inline applied-summary.
//
// The layout header also exposes a Publish button; the prototype keeps this
// in-page card too, so both remain — they target the same mutation.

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
    <section className="fe-dash-publish">
      <span className="fe-dash-publish-tile">
        <i className="pi pi-cloud-upload" aria-hidden />
      </span>
      <div className="fe-dash-publish-body">
        <h3 className="fe-dash-publish-heading">{t('publishHeading')}</h3>
        <p className="fe-dash-publish-desc">{t('publishDescription')}</p>
        {summary && <p className="fe-dash-publish-summary">{summary}</p>}
      </div>
      <div className="fe-dash-publish-action">
        <Button
          icon="pi pi-cloud-upload"
          label={publish.isPending ? t('publishing') : t('publishButton')}
          size="large"
          onClick={handlePublish}
          loading={publish.isPending}
          disabled={publish.isPending}
        />
      </div>
    </section>
  );
}
