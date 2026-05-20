// Full-page fallback — shown when navigating directly to /admin/users/invite
// (hard refresh, deep link, no-JS). Uses the same InviteUserForm body as the modal.
'use client';

import { useTranslations } from 'next-intl';
import { FormPageShell } from '@/components/modal/FormPageShell';
import { InviteUserForm } from '@/components/users/InviteUserForm';

export default function InviteUserPage() {
  const t = useTranslations('adminPages');

  return (
    <FormPageShell
      rootLabel="Gallium"
      listLabel={t('users.breadcrumb')}
      listHref="/admin/users"
      title={t('users.invite.title')}
    >
      {({ onDone, onDirtyChange }) => (
        <InviteUserForm onDone={onDone} onDirtyChange={onDirtyChange} />
      )}
    </FormPageShell>
  );
}
