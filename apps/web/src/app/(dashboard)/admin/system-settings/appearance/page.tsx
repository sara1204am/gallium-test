import { getTranslations } from 'next-intl/server';
import { SettingsCard } from '../_components/SettingsCard';
import { BrandingTabClient } from '../branding/branding-tab-client';
import { ThemesTabClient } from '../themes/themes-tab-client';
import { UxTabClient } from '../ux/ux-tab-client';

// 🎨 Appearance domain (§7): theme, branding and UX cards.
export default async function AppearanceDomainPage() {
  const t = await getTranslations('adminPages.systemSettings.tabs');
  return (
    <div className="ss-domain">
      <SettingsCard title={t('themes')} icon="pi-palette">
        <ThemesTabClient />
      </SettingsCard>
      <SettingsCard title={t('branding')} icon="pi-image">
        <BrandingTabClient />
      </SettingsCard>
      <SettingsCard title={t('ux')} icon="pi-desktop">
        <UxTabClient />
      </SettingsCard>
    </div>
  );
}
