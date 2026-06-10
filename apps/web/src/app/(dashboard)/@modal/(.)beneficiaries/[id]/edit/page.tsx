// Intercepting modal route — renders the "Edit beneficiary" form as a modal
// over /beneficiaries/[id] on soft navigation. A hard refresh / deep link
// falls through to the full-page fallback at beneficiaries/[id]/edit/page.tsx.
//
'use client';

import { use } from 'react';
import { ModalFormShell } from '@/components/modal/ModalFormShell';
import { BeneficiaryFormEngine } from '@/components/beneficiaries/BeneficiaryFormEngine';

export default function EditBeneficiaryModal({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);

  return (
    <ModalFormShell
      titleKey="beneficiaries.modal.editTitle"
      size="lg"
      formId="beneficiary-form"
      submitLabelKey="beneficiaries.form.actions.save"
    >
      {({ onDone, onDirtyChange, onSavingChange, formId }) => (
        <BeneficiaryFormEngine
          mode="edit"
          id={id}
          onDone={onDone}
          onDirtyChange={onDirtyChange}
          onSavingChange={onSavingChange}
          formId={formId}
        />
      )}
    </ModalFormShell>
  );
}
