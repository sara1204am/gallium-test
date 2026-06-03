import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { getCurrentUser } from '@/server/auth/get-current-user';
import { SettingsNav, type NavItem } from './_components/SettingsNav';

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  // Real auth gate: verify the session (not just cookie presence). A missing or
  // invalid session redirects to login, preserving the return path.
  const user = await getCurrentUser();
  if (!user) {
    redirect('/login?next=/settings/profile');
  }
  const t = await getTranslations('dashboardPages');
  const NAV_ITEMS: NavItem[] = [
    { href: '/settings/profile', label: t('settings.navProfile'), icon: 'pi pi-user' },
    { href: '/settings/security', label: t('settings.navSecurity'), icon: 'pi pi-shield' },
    { href: '/settings/bug-reports', label: t('settings.navBugReports'), icon: 'pi pi-bug' },
  ];
  // No <main> here — the AppShell already renders the page's <main> landmark.
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-6 md:flex-row md:gap-8 md:p-8">
      <aside className="shrink-0 md:w-52">
        <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--color-muted)]">
          {t('settings.heading')}
        </p>
        <SettingsNav items={NAV_ITEMS} />
      </aside>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
