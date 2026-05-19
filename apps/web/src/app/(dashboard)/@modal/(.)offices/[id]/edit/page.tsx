// Intercepting modal route — renders the "Edit office" form as a modal over
// /offices/[id] on soft navigation. A hard refresh / deep link falls through
// to the full-page fallback at offices/[id]/edit/page.tsx.
//
'use client';

import { use } from 'react';
import { ModalFormShell } from '@/components/modal/ModalFormShell';
import { OfficeForm } from '@/components/offices/OfficeForm';

export default function EditOfficeModal({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);

  return (
    <ModalFormShell titleKey="offices.modal.editTitle" size="lg">
      {({ onDone, onDirtyChange }) => (
        <OfficeForm mode="edit" id={id} onDone={onDone} onDirtyChange={onDirtyChange} />
      )}
    </ModalFormShell>
  );
}
