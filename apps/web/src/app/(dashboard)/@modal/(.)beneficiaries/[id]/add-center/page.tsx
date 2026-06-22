// Intercepting modal route — renders the "Add Center" enrollment picker as a
// modal over /beneficiaries/[id] on soft navigation. A hard refresh / deep link
// falls through to the full-page fallback at beneficiaries/[id]/add-center/page.tsx.
'use client';

import { use } from 'react';
import { ModalFormShell } from '@/components/modal/ModalFormShell';
import { AddCenterForm } from '@/components/beneficiaries/AddCenterForm';

export default function AddCenterModal({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);

  return (
    <ModalFormShell
      titleKey="case.addCenter.modal.title"
      size="md"
      formId="add-center-form"
      submitLabelKey="case.addCenter.submit"
    >
      {({ onDone, onDirtyChange, onSavingChange, formId }) => (
        <AddCenterForm
          beneficiaryId={id}
          onDone={onDone}
          onDirtyChange={onDirtyChange}
          onSavingChange={onSavingChange}
          formId={formId}
        />
      )}
    </ModalFormShell>
  );
}
