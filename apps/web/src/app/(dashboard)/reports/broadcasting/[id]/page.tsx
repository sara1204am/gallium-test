import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { prisma } from '@/server/prisma';
import BroadcastDetailClient from './BroadcastDetailClient';

interface Props {
  params: Promise<{ id: string }>;
}

export default async function BroadcastDetailPage({ params }: Props) {
  const { id } = await params;
  const t = await getTranslations('reports.broadcasting');
  const tRoot = await getTranslations('reports');

  const broadcasting = await prisma.broadcasting.findUnique({
    where: { id },
    include: {
      recipients: {
        select: { id: true, externalId: true, name: true, email: true, status: true, processedAt: true },
        orderBy: { processedAt: 'asc' },
      },
    },
  });

  if (!broadcasting) notFound();

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> / <Link href="/reports">{tRoot('title')}</Link> / <Link href="/reports/broadcasting">{t('title')}</Link> / {broadcasting.name}
        </p>
        <div style={styles.titleRow}>
          <div>
            <h1 style={styles.title}>{broadcasting.name}</h1>
            <p className="text-muted-foreground mt-1 text-sm">{t(`status.${broadcasting.status}`)}</p>
          </div>
        </div>
      </header>

      <BroadcastDetailClient
        broadcastId={id}
        totalCount={broadcasting.totalCount}
        initialStatus={broadcasting.status}
        recipients={broadcasting.recipients.map((r) => ({
          ...r,
          email: r.email ?? null,
          processedAt: r.processedAt?.toISOString() ?? null,
        }))}
      />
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
