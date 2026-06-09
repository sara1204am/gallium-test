'use client';

import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Skeleton } from 'primereact/skeleton';
import { Message } from 'primereact/message';
import { ConfirmDialog } from 'primereact/confirmdialog';
import { getProfile } from '@/lib/api/user';
import { ProfileNameForm } from './_components/ProfileNameForm';
import { ProfileContactForm } from './_components/ProfileContactForm';
import { ProfilePasswordForm } from './_components/ProfilePasswordForm';
import { ProfilePhotoCard } from './_components/ProfilePhotoCard';
import { ProfileEmailReadOnly } from './_components/ProfileEmailReadOnly';

function CardSkeleton() {
  return (
    <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] p-6">
      <Skeleton width="40%" height="1.2rem" className="mb-3" />
      <Skeleton width="70%" height="0.9rem" className="mb-5" />
      <div className="flex gap-4">
        <Skeleton width="100%" height="2.5rem" />
        <Skeleton width="100%" height="2.5rem" />
      </div>
    </div>
  );
}

export function ProfileClient() {
  const t = useTranslations('dashboardPages.settings.profile');
  const profileQuery = useQuery({ queryKey: ['profile'], queryFn: getProfile });

  if (profileQuery.isPending) {
    return (
      <div className="flex flex-col gap-6">
        <CardSkeleton />
        <CardSkeleton />
      </div>
    );
  }

  if (profileQuery.isError || !profileQuery.data) {
    return <Message severity="error" text={t('saveFailed')} className="w-full justify-start" />;
  }

  const profile = profileQuery.data;

  return (
    <>
      <ConfirmDialog group="settings-confirm" pt={{ root: { className: "g-confirm" } }} />
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[1.7fr_1fr]">
        <div className="flex flex-col gap-6">
          <ProfileNameForm profile={profile} />
          <ProfileContactForm profile={profile} />
          <ProfilePasswordForm />
        </div>
        <div className="flex flex-col gap-6">
          <ProfilePhotoCard profile={profile} />
          <ProfileEmailReadOnly profile={profile} />
        </div>
      </div>
    </>
  );
}
