import { getTranslations } from 'next-intl/server';
import { SettingsHeader } from '../_components/SettingsHeader';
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
      <SettingsHeader rootLabel={ts('heading')} title={t('title')} />
      <UserBugReportsClient />
    </div>
  );
}
