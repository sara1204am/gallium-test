import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { ProfileClient } from './profile-client';

export default async function ProfilePage() {
  const t = await getTranslations('dashboardPages');
  return (
    <>
      <header style={styles.header}>
        <p style={styles.crumb}><Link href="/">Gallium</Link> / {t('settings.heading')}</p>
        <h1 style={styles.title}>{t('settings.profile.title')}</h1>
      </header>
      <ProfileClient />
    </>
  );
}

const styles: Record<string, React.CSSProperties> = {
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 24 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  title: { margin: '4px 0 0', fontSize: 22, fontWeight: 600 },
};
