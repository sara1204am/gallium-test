import { getTranslations } from 'next-intl/server';
import { SettingsCard } from '../_components/SettingsCard';
import { FormatsTabClient } from '../formats/formats-tab-client';
import { LanguageTabClient } from '../language/language-tab-client';

// 🌍 Localization domain (§7): default language + date/time/timezone formats.
export default async function LocalizationDomainPage() {
  const t = await getTranslations('adminPages.systemSettings.tabs');
  return (
    <div className="ss-domain">
      <SettingsCard title={t('language')} icon="pi-language">
        <LanguageTabClient />
      </SettingsCard>
      <SettingsCard title={t('formats')} icon="pi-calendar">
        <FormatsTabClient />
      </SettingsCard>
    </div>
  );
}
