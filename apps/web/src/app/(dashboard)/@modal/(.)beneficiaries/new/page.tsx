// Intercepting modal route — renders the "Add beneficiary" form as a modal
// over /beneficiaries on soft navigation. A hard refresh / deep link falls
// through to the full-page fallback at beneficiaries/new/page.tsx.
//
'use client';

import { ModalFormShell } from '@/components/modal/ModalFormShell';
import { BeneficiaryForm } from '@/components/beneficiaries/BeneficiaryForm';

export default function NewBeneficiaryModal() {
  return (
    <ModalFormShell titleKey="beneficiaries.modal.createTitle" size="lg">
      {({ onDone, onDirtyChange }) => (
        <BeneficiaryForm mode="create" onDone={onDone} onDirtyChange={onDirtyChange} />
      )}
    </ModalFormShell>
  );
}
