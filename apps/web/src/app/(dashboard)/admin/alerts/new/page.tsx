// Full-page fallback for "Create alert" — hit on hard navigation / deep link.
// The `@modal/(.)admin/alerts/new` interceptor handles the soft-navigation
// modal; both render the SAME <AlertForm> body and honour the assistant's
// ?title=&content=&scheduledAt=&recipients= prefill query.
'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { FormPageShell } from '@/components/modal/FormPageShell';
import { AlertForm } from '@/components/alerts/AlertForm';
import { alertInitialFromParams } from '@/components/alerts/prefill';

function NewAlertContent() {
  const t = useTranslations('adminPages.alerts');
  const sp = useSearchParams();
  const initialData = alertInitialFromParams(sp);

  return (
    <FormPageShell
      rootLabel={t('breadcrumbAdmin')}
      listLabel={t('title')}
      listHref="/admin/alerts"
      title={t('createTitle')}
    >
      {({ onDone, onDirtyChange }) => (
        <AlertForm mode="create" initialData={initialData} onDone={onDone} onDirtyChange={onDirtyChange} />
      )}
    </FormPageShell>
  );
}

export default function NewAlertPage() {
  // `useSearchParams` requires a Suspense boundary in the App Router.
  return (
    <Suspense fallback={null}>
      <NewAlertContent />
    </Suspense>
  );
}
