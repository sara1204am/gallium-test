import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { ReviewerClient } from './reviewer-client';

export const metadata = { title: 'Reviewer Mode — Form Engine' };

interface Props {
  params: Promise<{ formUid: string }>;
}

export default async function FormEngineReviewerPage({ params }: Props) {
  const { formUid } = await params;
  const t = await getTranslations('formEngine.reviewer');

  return (
    <main className="flex flex-col h-[calc(100vh-var(--shell-header-height,64px))] overflow-hidden">
      <header style={{ padding: '16px 24px 12px', borderBottom: '1px solid var(--color-border)', flexShrink: 0 }}>
        <p style={{ margin: 0, color: 'var(--color-muted)', fontSize: 12 }}>
          <Link href="/admin/form-engine">Form Engine</Link>
          {' / '}
          <Link href="/admin/form-engine/workbench">Workbench</Link>
          {' / '}
          {t('breadcrumb')}
        </p>
        <h1 style={{ margin: '4px 0 0', fontSize: 20, fontWeight: 600 }}>{t('title')}</h1>
      </header>
      <div className="flex-1 overflow-y-auto">
        <ReviewerClient formUid={formUid} />
      </div>
    </main>
  );
}
