import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { SettingsNav } from './_components/SettingsNav';

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  if (!cookieStore.get('zn45_token')) {
    redirect('/login?next=/settings/profile');
  }
  const t = await getTranslations('dashboardPages');
  const NAV_ITEMS = [
    { href: '/settings/profile', label: t('settings.navProfile') },
    { href: '/settings/security', label: t('settings.navSecurity') },
    { href: '/settings/appearance', label: t('settings.navAppearance') },
    { href: '/settings/bug-reports', label: t('settings.navBugReports') },
  ];
  return (
    <main style={styles.page}>
      <aside style={styles.sidebar}>
        <p style={styles.heading}>{t('settings.heading')}</p>
        <SettingsNav items={NAV_ITEMS} />
      </aside>
      <div style={styles.content}>{children}</div>
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: { display: 'flex', maxWidth: 960, margin: '0 auto', gap: 32, padding: '32px 24px' },
  sidebar: { width: 180, flexShrink: 0 },
  heading: { margin: '0 0 12px', fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--color-muted)' },
  content: { flex: 1, minWidth: 0 },
};
