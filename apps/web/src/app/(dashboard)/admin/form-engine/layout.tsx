// Form Engine — admin section shell.
//
// Wraps every `/admin/form-engine/*` route with the section chrome that matches
// the Claude Design prototype: the `Gallium / Admin / Form Engine` breadcrumb,
// the H1 title + descriptive subtitle, the header actions (a "Docs" dropdown +
// "Publish to runtime" primary button), and the horizontal sub-nav (only
// Dashboard + Workbench). Renders inside the global dashboard layout (left
// sidebar + topbar).
//
// Auth: the Gallium session cookie (`ga10_token`). An unauthenticated visitor is
// redirected to `/login?next=/admin/form-engine` (mirrors master + the sibling
// `/admin` page). Casbin gating of the `form-engine` resource stays in the
// Route Handlers.

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { fullWidthPage } from '@/components/full-width-page';
import {
  FormEngineNav,
  HeaderActions,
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
  if (!cookieStore.get('ga10_token')) {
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
        actions={<HeaderActions />}
        nav={<FormEngineNav />}
      />
      {children}
    </main>
  );
}
