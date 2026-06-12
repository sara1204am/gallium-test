import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { cookies } from 'next/headers';
import { verifyAccessToken, type AccessClaims } from '@/server/auth/jwt';
import { COOKIE_NAMES } from '@/server/auth/cookies';
import { enforceForUser } from '@/server/auth/acl';
import { getSourceUpdates } from '@/server/services/report-marketplace.service';
import { prisma } from '@/server/prisma';
import TemplatesTable from './TemplatesTable';

export default async function TemplatesPage() {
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

  // Whoever can publish also moderates → show them the review-queue link.
  const canReview = await enforceForUser(prisma, claims.sub, claims.roles, 'report:publish', 'write');

  const templates = await prisma.reportTemplate.findMany({
    // Brief §15.1/§15.2 model: Templates is the user's OWN library — their
    // templates (any status) plus imported copies (which become theirs via
    // ownerId). Discovery of others' published templates lives in the
    // Marketplace; to use one you import it first. Generation of others'
    // published templates still works via /api/reports/generate (which allows
    // isPublished), so nothing breaks by scoping this list to the owner.
    where: { softDelete: false, ownerId: claims.sub },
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
      sourceTemplateId: true,
      sourceVersion: true,
      versions: { select: { id: true }, orderBy: { createdAt: 'desc' }, take: 1 },
    },
  });

  // BL-05: flag imported copies whose marketplace source has changed.
  const updates = await getSourceUpdates(templates);
  const rows = templates.map((tmpl) => ({
    ...tmpl,
    updateAvailable: updates.has(tmpl.id),
  }));

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> / <Link href="/reports">{tRoot('title')}</Link> / {t('title')}
        </p>
        <div style={styles.titleRow}>
          <h1 style={styles.title}>{t('title')}</h1>
          {canReview && (
            <Link href="/reports/templates/review" style={styles.reviewLink}>
              <i className="pi pi-inbox" style={{ marginRight: 6 }} />
              {t('reviewQueueLink')}
            </Link>
          )}
        </div>
      </header>

      <TemplatesTable templates={rows} />
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: { padding: '24px 20px 48px' },
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 16 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  titleRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  title: { margin: 0, fontSize: 22, fontWeight: 600 },
  reviewLink: { fontSize: 13, color: 'var(--color-primary, #2563eb)', textDecoration: 'none' },
};
