// Full-page fallback for /admin/alerts/new — shown on hard refresh / deep link
// / no-JS. Same AlertForm body the @modal interceptor uses, wrapped in page
// chrome instead of dialog chrome.
'use client';

import { useTranslations } from 'next-intl';
import { FormPageShell } from '@/components/modal/FormPageShell';
import { AlertForm } from '@/components/alerts/AlertForm';

export default function NewAlertPage() {
  const t = useTranslations('adminPages.alerts');

  return (
    <FormPageShell rootLabel="Gallium" listLabel={t('breadcrumb')} listHref="/admin/alerts" title={t('createTitle')}>
      {({ onDone, onDirtyChange }) => <AlertForm mode="create" onDone={onDone} onDirtyChange={onDirtyChange} />}
    </FormPageShell>
  );
}
