import { getTranslations } from 'next-intl/server';
import { UserBugReportsClient } from './user-bug-reports-client';

export async function generateMetadata() {
  const t = await getTranslations('bugReporter.history');
  return { title: t('title') };
}

export default async function UserBugReportsPage() {
  const t = await getTranslations('bugReporter.history');
  return (
    <main style={{ padding: '24px 32px' }}>
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>{t('title')}</h1>
      </div>
      <UserBugReportsClient />
    </main>
  );
}
