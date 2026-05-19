import { getTranslations } from 'next-intl/server';
import { AuditListClient } from './audit-list-client';

export async function generateMetadata() {
  const t = await getTranslations('adminPages');
  return { title: t('audit.metaTitle') };
}

export default async function AuditPage() {
  const t = await getTranslations('adminPages');
  return (
    <main style={{ padding: '24px 32px' }}>
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>{t('audit.title')}</h1>
        <p style={{ fontSize: 13, color: 'var(--color-muted)', marginTop: 4 }}>
          {t('audit.subtitle')}
        </p>
      </div>
      <AuditListClient />
    </main>
  );
}
