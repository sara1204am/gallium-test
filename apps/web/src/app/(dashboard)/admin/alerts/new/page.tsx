// Full-page fallback — shown when navigating directly to /admin/alerts/new
// (hard refresh, deep link, no-JS). Same AlertForm body as the modal route.
'use client';

import { useTranslations } from 'next-intl';
import { FormPageShell } from '@/components/modal/FormPageShell';
import { AlertForm } from '@/components/alerts/AlertForm';

export default function NewAlertPage() {
  const t = useTranslations('adminPages');

  return (
    <FormPageShell
      rootLabel="Gallium"
      listLabel={t('alerts.breadcrumb')}
      listHref="/admin/alerts"
      title={t('alerts.createTitle')}
    >
      {({ onDone, onDirtyChange }) => (
        <AlertForm onDone={onDone} onDirtyChange={onDirtyChange} />
      )}
    </FormPageShell>
  );
}
