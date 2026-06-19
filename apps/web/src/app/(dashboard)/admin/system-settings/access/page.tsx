import { getTranslations } from 'next-intl/server';
import { SettingsCard } from '../_components/SettingsCard';
import { LoginTabClient } from '../login/login-tab-client';

// 🔐 Access domain (§7): login + portal (LoginTabClient already splits these
// into Staff/Portal sub-tabs). Session & token TTLs are deferred (auth-core).
export default async function AccessDomainPage() {
  const t = await getTranslations('adminPages.systemSettings.tabs');
  return (
    <div className="ss-domain">
      <SettingsCard title={t('login')} icon="pi-sign-in">
        <LoginTabClient />
      </SettingsCard>
    </div>
  );
}
