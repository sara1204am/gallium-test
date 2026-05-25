// Form Engine — admin section shell.
//
// Wraps every `/admin/form-engine/*` route with the section header + sub-nav.
// Auth is the Gallium session cookie (the bespoke Casper `fe-auth.js` token
// login is dropped per PLAN §2.3): an unauthenticated visitor is redirected to
// the login page. Casbin gating of the `form-engine` resource happens in the
// Route Handlers (FE-2).

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { FormEngineNav } from './FormEngineNav';
import { fullWidthPage } from '@/components/full-width-page';

export const metadata = { title: 'Form Engine — Gallium Admin' };

export default async function FormEngineLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = await cookies();
  if (!cookieStore.get('zn45_token')) {
    redirect('/login?next=/admin/form-engine');
  }

  const t = await getTranslations('formEngine.shell');

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/" style={styles.crumbLink}>
            Gallium
          </Link>{' '}
          / <Link href="/admin" style={styles.crumbLink}>
            {t('adminCrumb')}
          </Link>{' '}
          / {t('title')}
        </p>
        <h1 style={styles.title}>{t('title')}</h1>
        <p style={styles.sub}>{t('subtitle')}</p>
      </header>
      <FormEngineNav />
      {children}
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: fullWidthPage,
  header: { paddingBottom: 16, marginBottom: 16 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  crumbLink: { color: 'var(--color-muted)', textDecoration: 'none' },
  title: { margin: '4px 0 0', fontSize: 22, fontWeight: 600 },
  sub: { margin: '4px 0 0', fontSize: 13, color: 'var(--color-muted)' },
};
