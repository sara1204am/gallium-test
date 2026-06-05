import { getTranslations } from 'next-intl/server';
import { SettingsHeader } from '../_components/SettingsHeader';
import { PushOptInCard } from './push-optin-card';

export default async function PushNotificationsPage() {
  const t = await getTranslations('dashboardPages.settings');
  return (
    <div className="flex flex-col gap-6">
      <SettingsHeader
        rootLabel={t('heading')}
        title={t('pushNotifications.title')}
        subtitle={t('pushNotifications.subtitle')}
      />
      <PushOptInCard />
    </div>
  );
}
