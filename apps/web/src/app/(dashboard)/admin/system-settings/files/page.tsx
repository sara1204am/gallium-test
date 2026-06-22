import { getTranslations } from 'next-intl/server';
import { SettingsCard } from '../_components/SettingsCard';
import { UploadsTabClient } from '../uploads/uploads-tab-client';

// 📁 Files domain (§7): upload size limits (branding / DMS / avatar).
export default async function FilesDomainPage() {
  const t = await getTranslations('adminPages.systemSettings.tabs');
  return (
    <div className="ss-domain">
      <SettingsCard title={t('uploads')} icon="pi-upload">
        <UploadsTabClient />
      </SettingsCard>
    </div>
  );
}
