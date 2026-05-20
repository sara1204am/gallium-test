// Full-page fallback for "Edit beneficiary".
//
// Hit on hard navigation / deep link / no-JS — the
// `@modal/(.)beneficiaries/[id]/edit` interceptor handles the soft-navigation
// modal. Both render the SAME `<BeneficiaryForm>` body
// On success returns to the detail page.
'use client';

import { use } from 'react';
import { useTranslations } from 'next-intl';
import { FormPageShell } from '@/components/modal/FormPageShell';
import { BeneficiaryForm } from '@/components/beneficiaries/BeneficiaryForm';

export default function EditBeneficiaryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const t = useTranslations('beneficiaries');

  return (
    <FormPageShell
      rootLabel={t('breadcrumbRoot')}
      listLabel={t('breadcrumbList')}
      listHref={`/beneficiaries/${id}`}
      title={t('form.editTitle')}
    >
      {({ onDone, onDirtyChange }) => (
        <BeneficiaryForm mode="edit" id={id} onDone={onDone} onDirtyChange={onDirtyChange} />
      )}
    </FormPageShell>
  );
}
