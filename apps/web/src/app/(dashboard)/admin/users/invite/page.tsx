// Full-page fallback — shown when navigating directly to /admin/users/invite
// (hard refresh, deep link, no-JS). Uses the same InviteUserForm body as the modal.
'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { InviteUserForm } from '@/components/users/InviteUserForm';

export default function InviteUserPage() {
  const t      = useTranslations('adminPages');
  const router = useRouter();

  function onDone() {
    router.push('/admin/users');
  }

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link>{' / '}
          <Link href="/admin/users">{t('users.breadcrumb')}</Link>{' / '}
          {t('users.invite.breadcrumb')}
        </p>
        <h1 style={styles.title}>{t('users.invite.title')}</h1>
      </header>
      <InviteUserForm onDone={onDone} />
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page:   { maxWidth: 640, margin: '0 auto', padding: '24px 24px 64px' },
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 24 },
  crumb:  { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  title:  { margin: '4px 0 0', fontSize: 22, fontWeight: 600 },
};
