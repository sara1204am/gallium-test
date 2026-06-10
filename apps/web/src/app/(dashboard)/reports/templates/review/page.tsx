import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { cookies } from 'next/headers';
import { verifyAccessToken, type AccessClaims } from '@/server/auth/jwt';
import { COOKIE_NAMES } from '@/server/auth/cookies';
import { enforceForUser } from '@/server/auth/acl';
import { ForbiddenError } from '@/server/http/errors';
import { prisma } from '@/server/prisma';
import TemplatesTable from '../TemplatesTable';

// D2: cross-owner review queue. Only holders of `report:publish` (the
// approvers) may see it; lists every template currently in_review.
export default async function ReviewQueuePage() {
  const t = await getTranslations('reports.templates');
  const tRoot = await getTranslations('reports');

  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAMES.access)?.value ?? '';
  let claims: AccessClaims;
  try {
    claims = await verifyAccessToken(token);
  } catch {
    throw new Error('unauthorized');
  }

  const canReview = await enforceForUser(prisma, claims.sub, claims.roles, 'report:publish', 'write');
  if (!canReview) throw new ForbiddenError('report:publish:write');

  const templates = await prisma.reportTemplate.findMany({
    where: { softDelete: false, lifecycleStatus: 'in_review' },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      name: true,
      slug: true,
      version: true,
      category: true,
      isPublished: true,
      lifecycleStatus: true,
      createdAt: true,
      versions: { select: { id: true }, orderBy: { createdAt: 'desc' }, take: 1 },
    },
  });

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> / <Link href="/reports">{tRoot('title')}</Link> /{' '}
          <Link href="/reports/templates">{t('title')}</Link> / {t('reviewQueue')}
        </p>
        <div style={styles.titleRow}>
          <h1 style={styles.title}>{t('reviewQueue')}</h1>
        </div>
      </header>

      {templates.length === 0 ? (
        <p className="text-muted-foreground py-8 text-center text-sm">{t('reviewEmpty')}</p>
      ) : (
        <TemplatesTable templates={templates} />
      )}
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
