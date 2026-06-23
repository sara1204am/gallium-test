import { getTranslations } from 'next-intl/server';
import { SettingsCard } from '../_components/SettingsCard';
import { SearchTabClient } from '../search/search-tab-client';

// 🔎 Data & Search domain (§7): search limits, pagination and export caps
// (SearchTabClient groups all three).
export default async function DataDomainPage() {
  const t = await getTranslations('adminPages.systemSettings.tabs');
  return (
    <div className="ss-domain">
      <SettingsCard title={t('search')} icon="pi-search">
        <SearchTabClient />
      </SettingsCard>
    </div>
  );
}
