import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { prisma } from '@/server/prisma';
import TemplatesTable from './TemplatesTable';
import NewTemplateButton from './NewTemplateButton';

export default async function TemplatesPage() {
  const t = await getTranslations('reports.templates');
  const tRoot = await getTranslations('reports');

  const templates = await prisma.reportTemplate.findMany({
    where: { softDelete: false },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      name: true,
      slug: true,
      category: true,
      isPublished: true,
      createdAt: true,
      versions: { select: { id: true }, orderBy: { createdAt: 'desc' }, take: 1 },
    },
  });

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> / <Link href="/reports">{tRoot('title')}</Link> / {t('title')}
        </p>
        <div style={styles.titleRow}>
          <h1 style={styles.title}>{t('title')}</h1>
          <NewTemplateButton />
        </div>
      </header>

      <TemplatesTable templates={templates} />
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: { maxWidth: 1200, margin: '0 auto', padding: '24px 24px 64px' },
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 24 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  titleRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  title: { margin: 0, fontSize: 22, fontWeight: 600 },
};
