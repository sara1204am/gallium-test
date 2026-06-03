import { getTranslations } from 'next-intl/server';
import { SettingsCrumb } from '../_components/SettingsCrumb';
import { UserBugReportsClient } from './user-bug-reports-client';

export async function generateMetadata() {
  const t = await getTranslations('bugReporter.history');
  return { title: t('title') };
}

export default async function UserBugReportsPage() {
  const t = await getTranslations('bugReporter.history');
  const ts = await getTranslations('dashboardPages.settings');
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <SettingsCrumb rootLabel={ts('heading')} current={t('title')} />
        <h1 className="m-0 text-[22px] font-semibold text-[var(--color-fg)]">{t('title')}</h1>
      </header>
      <UserBugReportsClient />
    </div>
  );
}
