import { getTranslations } from 'next-intl/server';
import { ActivitiesListClient } from './activities-list-client';

export const dynamic = 'force-dynamic';

export default async function ActivitiesPage() {
  const t = await getTranslations('organization.activities');
  return (
    <main style={{ padding: 24 }}>
      <h1 style={{ margin: 0, fontSize: 22, fontWeight: 600 }}>{t('title')}</h1>
      <p style={{ margin: '2px 0 16px', fontSize: 13, color: 'var(--color-muted)' }}>{t('description')}</p>
      <ActivitiesListClient />
    </main>
  );
}
