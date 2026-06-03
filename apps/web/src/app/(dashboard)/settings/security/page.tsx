import { getTranslations } from 'next-intl/server';
import { SettingsHeader } from '../_components/SettingsHeader';
import { SecurityClient } from './security-client';

export default async function SecurityPage() {
  const t = await getTranslations('dashboardPages.settings');
  return (
    <div className="flex flex-col gap-6">
      <SettingsHeader
        rootLabel={t('heading')}
        title={t('security.title')}
        subtitle={t('security.passkeysCaption')}
      />
      <SecurityClient />
    </div>
  );
}
