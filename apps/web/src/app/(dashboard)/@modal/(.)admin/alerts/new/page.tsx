// Intercepting modal route — renders the "Create alert" form as a modal over
// /admin/alerts on soft navigation. A hard refresh / deep link falls through to
// the full-page fallback at admin/alerts/new/page.tsx.
//
// Net-new route added for the AI assistant's "create alert" prefill deep-link
// (the alerts list previously opened the form via local component state only).
'use client';

import { useSearchParams } from 'next/navigation';
import { ModalFormShell } from '@/components/modal/ModalFormShell';
import { AlertForm } from '@/components/alerts/AlertForm';
import { alertInitialFromParams } from '@/components/alerts/prefill';

export default function NewAlertModal() {
  const sp = useSearchParams();
  const initialData = alertInitialFromParams(sp);

  return (
    <ModalFormShell titleKey="adminPages.alerts.createTitle" size="lg">
      {({ onDone, onDirtyChange }) => (
        <AlertForm mode="create" initialData={initialData} onDone={onDone} onDirtyChange={onDirtyChange} />
      )}
    </ModalFormShell>
  );
}
