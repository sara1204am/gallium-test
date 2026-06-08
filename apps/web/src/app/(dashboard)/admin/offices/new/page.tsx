// Full-page fallback for "Add office".
//
// Hit on hard navigation / deep link / no-JS — the `@modal/(.)offices/new`
// interceptor handles the soft-navigation modal. Both render the SAME
// chrome-agnostic `<OfficeForm>` body.
// Honours the optional `?parentId=` query (the "add child office" flow).
'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { FormPageShell } from '@/components/modal/FormPageShell';
import { OfficeForm } from '@/components/offices/OfficeForm';

function NewOfficeContent() {
  const t = useTranslations('offices');
  const searchParams = useSearchParams();
  const parentId = searchParams.get('parentId') ?? '';

  return (
    <FormPageShell
      rootLabel={t('breadcrumbRoot')}
      listLabel={t('breadcrumbList')}
      listHref="/admin/offices"
      title={t('form.createTitle')}
    >
      {({ onDone, onDirtyChange }) => (
        <OfficeForm
          mode="create"
          defaultParentId={parentId}
          onDone={onDone}
          onDirtyChange={onDirtyChange}
        />
      )}
    </FormPageShell>
  );
}

export default function NewOfficePage() {
  // `useSearchParams` requires a Suspense boundary in the App Router.
  return (
    <Suspense fallback={null}>
      <NewOfficeContent />
    </Suspense>
  );
}
