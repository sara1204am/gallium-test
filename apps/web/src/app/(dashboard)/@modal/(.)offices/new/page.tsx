// Intercepting modal route — renders the "Add office" form as a modal over
// /offices on soft navigation. A hard refresh / deep link falls through to the
// full-page fallback at offices/new/page.tsx.
//
// Honours the optional `?parentId=` query (the "add child office" flow).
//
'use client';

import { useSearchParams } from 'next/navigation';
import { ModalFormShell } from '@/components/modal/ModalFormShell';
import { OfficeForm } from '@/components/offices/OfficeForm';

export default function NewOfficeModal() {
  const searchParams = useSearchParams();
  const parentId = searchParams.get('parentId') ?? '';

  return (
    <ModalFormShell titleKey="offices.modal.createTitle" size="lg">
      {({ onDone, onDirtyChange }) => (
        <OfficeForm
          mode="create"
          defaultParentId={parentId}
          onDone={onDone}
          onDirtyChange={onDirtyChange}
        />
      )}
    </ModalFormShell>
  );
}
