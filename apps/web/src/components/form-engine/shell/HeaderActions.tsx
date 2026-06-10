'use client';

// Form Engine — SectionHeader actions (header right slot).
//
// Faithful port of the prototype's header actions (tmp/form_engine/src/app.jsx):
// a "Docs" dropdown followed by a primary "Publish to runtime" button. The
// publish action calls the existing `usePublishPackage()` hook and reports the
// outcome via the global Toast context (no local PrimeReact Toast instance).
//
// Client component (the publish mutation + Docs popover need browser state). It
// is mounted in the server `layout.tsx` via the SectionHeader `actions` slot.

import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { useToast } from '@/context/ToastContext';
import { usePublishPackage } from '../hooks/useFormEngine';
import { DocsDropdown } from './DocsDropdown';

export function HeaderActions() {
  const t = useTranslations('formEngine.header');
  const td = useTranslations('formEngine.dashboard');
  const publish = usePublishPackage();
  const toast = useToast();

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
        toast.success(td('publishSuccessTitle'), detail);
      },
      onError: (err) => {
        toast.error(
          td('publishErrorTitle'),
          err instanceof Error ? err.message : td('publishErrorGeneric'),
        );
      },
    });
  }

  return (
    <>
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
