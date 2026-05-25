// Form Engine — admin section shell (Phase 3).
//
// Wraps every `/admin/form-engine/*` route with the section chrome: the
// `Gallium / Admin / Form Engine` breadcrumb, the H1 title + descriptive
// subtitle, and the horizontal sub-nav (Dashboard / Workbench / Catalogs /
// Services). Renders inside the global dashboard layout (left sidebar + topbar).
//
// Auth: the Gallium session cookie (`zn45_token`). An unauthenticated visitor is
// redirected to `/login?next=/admin/form-engine` (mirrors master + the sibling
// `/admin` page). Casbin gating of the `form-engine` resource stays in the
// Route Handlers.

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { fullWidthPage } from '@/components/full-width-page';
import {
  FormEngineNav,
  SectionHeader,
} from '@/components/form-engine';
import '@/components/form-engine/form-engine.css';

export async function generateMetadata() {
  const t = await getTranslations('formEngine.shell');
  return { title: `${t('title')} — Gallium Admin` };
}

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
    <main className="fe-scope" style={fullWidthPage}>
      <SectionHeader
        breadcrumb={[
          { label: 'Gallium', href: '/' },
          { label: t('adminCrumb'), href: '/admin' },
          { label: t('title') },
        ]}
        title={t('title')}
        subtitle={t('subtitle')}
        nav={<FormEngineNav />}
      />
      {children}
    </main>
  );
}
