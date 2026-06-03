import { getTranslations } from 'next-intl/server';
import { SettingsCrumb } from '../_components/SettingsCrumb';
import { SecurityClient } from './security-client';

export default async function SecurityPage() {
  const t = await getTranslations('dashboardPages.settings');
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <SettingsCrumb rootLabel={t('heading')} current={t('security.title')} />
        <h1 className="m-0 text-[22px] font-semibold text-[var(--color-fg)]">{t('security.title')}</h1>
        <p className="m-0 text-sm text-[var(--color-muted)]">{t('security.passkeysCaption')}</p>
      </header>
      <SecurityClient />
    </div>
  );
}
