// Full-page fallback for "Add Center" enrollment picker.
//
// Rendered on hard navigation / deep link / no-JS — the
// `@modal/(.)beneficiaries/[id]/add-center` interceptor handles the
// soft-navigation modal. Both render the SAME `<AddCenterForm>` body.
// On success returns to the beneficiary detail page (enrollments tab).
'use client';

import { use } from 'react';
import { useTranslations } from 'next-intl';
import { FormPageShell } from '@/components/modal/FormPageShell';
import { AddCenterForm } from '@/components/beneficiaries/AddCenterForm';

export default function AddCenterPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const t = useTranslations('beneficiaries');
  const tCase = useTranslations('case.addCenter');

  return (
    <FormPageShell
      rootLabel={t('breadcrumbRoot')}
      listLabel={t('breadcrumbList')}
      listHref={`/beneficiaries/${id}`}
      title={tCase('page.title')}
    >
      {({ onDone, onDirtyChange }) => (
        <AddCenterForm
          beneficiaryId={id}
          onDone={onDone}
          onDirtyChange={onDirtyChange}
        />
      )}
    </FormPageShell>
  );
}
