// Full-page fallback — shown when navigating directly to /admin/consent/new
// (hard refresh, deep link, no-JS). Uses the same ConsentForm body as the modal.
'use client';

import { useTranslations } from 'next-intl';
import { FormPageShell } from '@/components/modal/FormPageShell';
import { ConsentForm } from '@/components/consent/ConsentForm';

export default function NewConsentPage() {
  const t = useTranslations('adminPages');

  return (
    <FormPageShell
      rootLabel="Gallium"
      listLabel={t('consent.breadcrumb')}
      listHref="/admin/consent"
      title={t('consent.newTitle')}
    >
      {({ onDone, onDirtyChange }) => (
        <ConsentForm onDone={onDone} onDirtyChange={onDirtyChange} />
      )}
    </FormPageShell>
  );
}
