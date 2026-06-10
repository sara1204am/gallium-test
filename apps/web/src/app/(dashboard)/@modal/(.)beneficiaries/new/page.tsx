// Intercepting modal route — renders the "Add beneficiary" form as a modal
// over /beneficiaries on soft navigation. A hard refresh / deep link falls
// through to the full-page fallback at beneficiaries/new/page.tsx.
//
// Honours `?firstName=&lastName=&email=&office=` query-param prefill (the AI
// assistant's "create beneficiary" deep-link).
'use client';

import { useSearchParams } from 'next/navigation';
import { ModalFormShell } from '@/components/modal/ModalFormShell';
import { BeneficiaryFormEngine } from '@/components/beneficiaries/BeneficiaryFormEngine';

export default function NewBeneficiaryModal() {
  const sp = useSearchParams();
  const prefill = {
    firstName: sp.get('firstName') ?? '',
    lastName: sp.get('lastName') ?? '',
    email: sp.get('email') ?? '',
    officeId: sp.get('officeId') ?? sp.get('office') ?? '',
  };

  return (
    <ModalFormShell
      titleKey="beneficiaries.modal.createTitle"
      size="lg"
      formId="beneficiary-form"
      submitLabelKey="beneficiaries.form.actions.create"
    >
      {({ onDone, onDirtyChange, onSavingChange, formId }) => (
        <BeneficiaryFormEngine
          mode="create"
          prefill={prefill}
          onDone={onDone}
          onDirtyChange={onDirtyChange}
          onSavingChange={onSavingChange}
          formId={formId}
        />
      )}
    </ModalFormShell>
  );
}
