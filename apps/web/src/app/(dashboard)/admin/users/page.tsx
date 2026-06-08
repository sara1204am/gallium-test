import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { AdminUserListClient } from './admin-user-list-client';
import { fullWidthPage } from '@/components/full-width-page';

export async function generateMetadata() {
  const t = await getTranslations('adminPages');
  return { title: t('users.metaTitle') };
}

export default async function AdminUsersPage() {
  const t = await getTranslations('adminPages');
  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> / Admin / {t('users.breadcrumb')}
        </p>
        <div style={styles.titleRow}>
          <div>
            <h1 style={styles.title}>{t('users.title')}</h1>
            <p style={styles.sub}>{t('users.subtitle')}</p>
          </div>
          <Link href="/admin/users/invite" style={styles.addBtn}>
            {t('users.inviteUser')}
          </Link>
        </div>
      </header>
      <AdminUserListClient />
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: fullWidthPage,
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 24 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  titleRow: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginTop: 4 },
  title: { margin: 0, fontSize: 22, fontWeight: 600 },
  sub: { margin: '2px 0 0', fontSize: 13, color: 'var(--color-muted)' },
  addBtn: {
    background: 'var(--color-primary)',
    color: 'var(--color-primary-fg)',
    border: 'none',
    borderRadius: 'var(--radius)',
    padding: '8px 14px',
    fontSize: 14,
    fontWeight: 500,
    textDecoration: 'none',
    flexShrink: 0,
    marginTop: 4,
  },
};
