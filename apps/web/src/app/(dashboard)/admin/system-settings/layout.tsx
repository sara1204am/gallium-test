import type { ReactNode } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { cookies } from 'next/headers';
import { isSuperAdmin } from '@ga10/shared';
import { verifyAccessToken } from '@/server/auth/jwt';
import { COOKIE_NAMES } from '@/server/auth/cookies';
import { SuperadminBadge } from './_components/SuperadminBadge';
import { SettingsNav } from './tab-bar';

async function isSuperadmin(): Promise<boolean> {
  try {
    const token = (await cookies()).get(COOKIE_NAMES.access)?.value;
    if (!token) return false;
    const claims = await verifyAccessToken(token);
    return isSuperAdmin(claims.roles);
  } catch {
    return false;
  }
}

export default async function SystemSettingsLayout({ children }: { children: ReactNode }) {
  if (!(await isSuperadmin())) notFound();
  const t = await getTranslations('adminPages.systemSettings');
  return (
    <main style={{ padding: '28px 20px 72px' }}>
      <p style={{ margin: '0 0 6px', color: 'var(--color-muted)', fontSize: 13 }}>
        <Link href="/">Gallium</Link>{' / '}
        <Link href="/admin">Admin</Link>{' / '}
        <span style={{ color: 'var(--color-fg)', fontWeight: 500 }}>{t('breadcrumb')}</span>
      </p>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>{t('title')}</h1>
          <p style={{ margin: '6px 0 0', color: 'var(--color-muted)', fontSize: 14 }}>{t('subtitle')}</p>
        </div>
        <SuperadminBadge />
      </header>
      <div className="ss-card ss-layout">
        <SettingsNav />
        <div className="ss-content">{children}</div>
      </div>
    </main>
  );
}
