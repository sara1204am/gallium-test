import { getTranslations } from 'next-intl/server';
import { SettingsCrumb } from '../_components/SettingsCrumb';
import { ProfileClient } from './profile-client';

export default async function ProfilePage() {
  const t = await getTranslations('dashboardPages.settings');
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <SettingsCrumb rootLabel={t('heading')} current={t('profile.title')} />
        <h1 className="m-0 text-[22px] font-semibold text-[var(--color-fg)]">{t('profile.title')}</h1>
        <p className="m-0 text-sm text-[var(--color-muted)]">{t('profile.subtitle')}</p>
      </header>
      <ProfileClient />
    </div>
  );
}
