import { getTranslations } from 'next-intl/server';
import { SettingsCard } from '../_components/SettingsCard';
import { PerformanceTabClient } from './performance-tab-client';

// ⚡ Performance domain (§7): server cache TTLs, client catalog max-age and
// search cache (PerformanceTabClient groups these).
export default async function PerformanceDomainPage() {
  const t = await getTranslations('adminPages.systemSettings.tabs');
  return (
    <div className="ss-domain">
      <SettingsCard title={t('performance')} icon="pi-bolt">
        <PerformanceTabClient />
      </SettingsCard>
    </div>
  );
}
