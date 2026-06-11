// Full-page fallback for "Add beneficiary".
//
// Hit on hard navigation / deep link / no-JS — the `@modal/(.)beneficiaries/new`
// interceptor handles the soft-navigation modal. Both render the SAME
// chrome-agnostic `<BeneficiaryForm>` body and honour the assistant's
// `?firstName=&lastName=&email=&office=` prefill query.
'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { FormPageShell } from '@/components/modal/FormPageShell';
import { BeneficiaryFormEngine } from '@/components/beneficiaries/BeneficiaryFormEngine';

function NewBeneficiaryContent() {
  const t = useTranslations('beneficiaries');
  const sp = useSearchParams();
  const prefill = {
    firstName: sp.get('firstName') ?? '',
    lastName: sp.get('lastName') ?? '',
    email: sp.get('email') ?? '',
    officeId: sp.get('officeId') ?? sp.get('office') ?? '',
  };

  return (
    <FormPageShell
      rootLabel={t('breadcrumbRoot')}
      listLabel={t('breadcrumbList')}
      listHref="/beneficiaries"
      title={t('form.createTitle')}
    >
      {({ onDone, onDirtyChange }) => (
        <BeneficiaryFormEngine mode="create" prefill={prefill} onDone={onDone} onDirtyChange={onDirtyChange} />
      )}
    </FormPageShell>
  );
}

export default function NewBeneficiaryPage() {
  // `useSearchParams` requires a Suspense boundary in the App Router.
  return (
    <Suspense fallback={null}>
      <NewBeneficiaryContent />
    </Suspense>
  );
}
