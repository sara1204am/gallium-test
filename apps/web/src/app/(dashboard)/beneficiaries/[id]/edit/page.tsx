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
import { BeneficiaryFormEngine } from '@/components/beneficiaries/BeneficiaryFormEngine';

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
        <BeneficiaryFormEngine mode="edit" id={id} onDone={onDone} onDirtyChange={onDirtyChange} />
      )}
    </FormPageShell>
  );
}
