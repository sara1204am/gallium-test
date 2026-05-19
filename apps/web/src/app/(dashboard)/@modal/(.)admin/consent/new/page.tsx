// Intercepting route — renders "create consent agreement" as a modal when
// soft-navigating from /admin/consent. Hard nav / refresh falls through to
// /admin/consent/new/page.tsx.
'use client';

import { useRouter } from 'next/navigation';
import { RouteModal } from '@/components/modal/RouteModal';
import { ConsentForm } from '@/components/consent/ConsentForm';
import { useState } from 'react';

export default function NewConsentModal() {
  const router = useRouter();
  const [isDirty, setIsDirty] = useState(false);

  function onDone() {
    router.back();
    router.refresh();
  }

  return (
    <RouteModal titleKey="admin.consent.newTitle" size="md" isDirty={isDirty}>
      <ConsentForm onDone={onDone} onDirtyChange={setIsDirty} />
    </RouteModal>
  );
}
