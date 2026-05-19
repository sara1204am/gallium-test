// Intercepting route — renders "invite user" form as a modal when
// soft-navigating from /admin/users. Hard nav / refresh falls through to
// /admin/users/invite/page.tsx.
'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { RouteModal } from '@/components/modal/RouteModal';
import { InviteUserForm } from '@/components/users/InviteUserForm';

export default function InviteUserModal() {
  const router = useRouter();
  const [isDirty, setIsDirty] = useState(false);

  function onDone() {
    router.back();
    router.refresh();
  }

  return (
    <RouteModal titleKey="admin.users.modal.inviteTitle" size="md" isDirty={isDirty}>
      <InviteUserForm onDone={onDone} onDirtyChange={setIsDirty} />
    </RouteModal>
  );
}
