// Intercepting route — renders user edit form as a modal when soft-navigating
// from /admin/users. Hard nav / refresh falls through to /admin/users/[id]/page.tsx.
//
// SD-1 verdict: admin/users/[id] has a profile EDIT form (+ roles/offices tabs).
// We intercept [id] directly and show the profile edit form in the modal;
// the full-page route preserves all three tabs.
'use client';

import { use, useState } from 'react';
import { useRouter } from 'next/navigation';
import { RouteModal } from '@/components/modal/RouteModal';
import { UserEditForm } from '@/components/users/UserEditForm';

export default function UserEditModal({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [isDirty, setIsDirty] = useState(false);

  function onDone() {
    router.back();
    router.refresh();
  }

  return (
    <RouteModal titleKey="admin.users.modal.editTitle" size="md" isDirty={isDirty}>
      <UserEditForm id={id} onDone={onDone} onDirtyChange={setIsDirty} />
    </RouteModal>
  );
}
