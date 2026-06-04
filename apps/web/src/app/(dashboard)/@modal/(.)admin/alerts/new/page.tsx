// Intercepting route — renders "create alert" as a modal when soft-navigating
// from /admin/alerts. Hard nav / refresh falls through to
// /admin/alerts/new/page.tsx.
'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { RouteModal } from '@/components/modal/RouteModal';
import { AlertForm } from '@/components/alerts/AlertForm';

export default function NewAlertModal() {
  const router = useRouter();
  const [isDirty, setIsDirty] = useState(false);

  function onDone() {
    router.back();
    router.refresh();
  }

  return (
    <RouteModal titleKey="adminPages.alerts.createTitle" size="lg" isDirty={isDirty}>
      <AlertForm mode="create" onDone={onDone} onDirtyChange={setIsDirty} />
    </RouteModal>
  );
}
