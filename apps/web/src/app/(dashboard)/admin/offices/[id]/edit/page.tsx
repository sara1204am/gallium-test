// Full-page fallback for "Edit office".
//
// Hit on hard navigation / deep link / no-JS — the
// `@modal/(.)offices/[id]/edit` interceptor handles the soft-navigation modal.
// Both render the SAME `<OfficeForm>` body.
// On success returns to the office detail page.
'use client';

import { use } from 'react';
import { useTranslations } from 'next-intl';
import { FormPageShell } from '@/components/modal/FormPageShell';
import { OfficeForm } from '@/components/offices/OfficeForm';

export default function EditOfficePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const t = useTranslations('offices');

  return (
    <FormPageShell
      rootLabel={t('breadcrumbRoot')}
      listLabel={t('breadcrumbList')}
      listHref={`/admin/offices/${id}`}
      title={t('form.editTitle')}
    >
      {({ onDone, onDirtyChange }) => (
        <OfficeForm mode="edit" id={id} onDone={onDone} onDirtyChange={onDirtyChange} />
      )}
    </FormPageShell>
  );
}
