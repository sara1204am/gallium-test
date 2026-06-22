import { getTranslations } from 'next-intl/server';
import { IndicatorsListClient } from './indicators-list-client';

export const dynamic = 'force-dynamic';

export default async function IndicatorsPage() {
  const t = await getTranslations('outcomes.indicators');
  return (
    <main style={{ padding: 24 }}>
      <h1 style={{ margin: 0, fontSize: 22, fontWeight: 600 }}>{t('title')}</h1>
      <p style={{ margin: '2px 0 16px', fontSize: 13, color: 'var(--color-muted)' }}>
        {t('description')}
      </p>
      <IndicatorsListClient />
    </main>
  );
}
