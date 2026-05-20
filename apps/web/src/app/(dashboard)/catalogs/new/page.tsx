// Full-page fallback for "Add catalog".
//
// Hit on hard navigation / deep link / no-JS — the `@modal/(.)catalogs/new`
// interceptor handles the soft-navigation modal. Both render the SAME
// chrome-agnostic `<CatalogForm>` body.
'use client';

import { useTranslations } from 'next-intl';
import { FormPageShell } from '@/components/modal/FormPageShell';
import { CatalogForm } from '@/components/catalogs/CatalogForm';

export default function NewCatalogPage() {
  const t = useTranslations('catalogs');

  return (
    <FormPageShell
      rootLabel={t('breadcrumbRoot')}
      listLabel={t('breadcrumbList')}
      listHref="/catalogs"
      title={t('form.createTitle')}
    >
      {({ onDone, onDirtyChange }) => (
        <CatalogForm mode="create" onDone={onDone} onDirtyChange={onDirtyChange} />
      )}
    </FormPageShell>
  );
}
