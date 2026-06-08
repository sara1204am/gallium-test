'use client';

// Form Engine — SectionHeader actions (header right slot).
//
// Faithful port of the prototype's header actions (tmp/form_engine/src/app.jsx):
// a "Docs" dropdown followed by a primary "Publish to runtime" button. The
// publish action calls the existing `usePublishPackage()` hook and reports the
// outcome via a PrimeReact Toast.
//
// Client component (the publish mutation + Docs popover need browser state). It
// is mounted in the server `layout.tsx` via the SectionHeader `actions` slot.

import { useRef } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Toast } from 'primereact/toast';
import { usePublishPackage } from '../hooks/useFormEngine';
import { DocsDropdown } from './DocsDropdown';

export function HeaderActions() {
  const t = useTranslations('formEngine.header');
  const td = useTranslations('formEngine.dashboard');
  const publish = usePublishPackage();
  const toastRef = useRef<Toast>(null);

  function handlePublish() {
    publish.mutate(undefined, {
      onSuccess: (result) => {
        const detail = td('publishSuccessSummary', {
          version: result.packageVersion,
          forms: result.formsApplied,
          services: result.servicesApplied,
          catalogs: result.catalogsApplied,
          translations: result.translationsWritten,
        });
        toastRef.current?.show({
          severity: 'success',
          summary: td('publishSuccessTitle'),
          detail,
          life: 4000,
        });
      },
      onError: (err) => {
        toastRef.current?.show({
          severity: 'error',
          summary: td('publishErrorTitle'),
          detail:
            err instanceof Error ? err.message : td('publishErrorGeneric'),
          life: 5000,
        });
      },
    });
  }

  return (
    <>
      <Toast ref={toastRef} />
      <DocsDropdown />
      <Button
        icon="pi pi-cloud-upload"
        label={publish.isPending ? td('publishing') : t('publish')}
        onClick={handlePublish}
        loading={publish.isPending}
        disabled={publish.isPending}
      />
    </>
  );
}
