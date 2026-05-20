// Full-page fallback for "Add beneficiary".
//
// Hit on hard navigation / deep link / no-JS — the `@modal/(.)beneficiaries/new`
// interceptor handles the soft-navigation modal. Both render the SAME
// chrome-agnostic `<BeneficiaryForm>` body.
'use client';

import { useTranslations } from 'next-intl';
import { FormPageShell } from '@/components/modal/FormPageShell';
import { BeneficiaryForm } from '@/components/beneficiaries/BeneficiaryForm';

export default function NewBeneficiaryPage() {
  const t = useTranslations('beneficiaries');

  return (
    <FormPageShell
      rootLabel={t('breadcrumbRoot')}
      listLabel={t('breadcrumbList')}
      listHref="/beneficiaries"
      title={t('form.createTitle')}
    >
      {({ onDone, onDirtyChange }) => (
        <BeneficiaryForm mode="create" onDone={onDone} onDirtyChange={onDirtyChange} />
      )}
    </FormPageShell>
  );
}
