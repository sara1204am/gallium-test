import { getTranslations } from 'next-intl/server';
import { SettingsHeader } from '../_components/SettingsHeader';
import { ProfileClient } from './profile-client';

export default async function ProfilePage() {
  const t = await getTranslations('dashboardPages.settings');
  return (
    <div className="flex flex-col gap-6">
      <SettingsHeader rootLabel={t('heading')} title={t('profile.title')} subtitle={t('profile.subtitle')} />
      <ProfileClient />
    </div>
  );
}
