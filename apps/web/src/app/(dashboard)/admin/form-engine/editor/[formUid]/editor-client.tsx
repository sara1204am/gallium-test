'use client';

// Form Engine — editor route client wrapper.
//
// FE-5. Loads the workbench form for the route's `formUid` via TanStack
// Query and renders the editor canvas, or a loading / error state.

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ProgressSpinner } from 'primereact/progressspinner';
import { Message } from 'primereact/message';
import { FormEngineEditor, useWorkbenchForm } from '@/components/form-engine/editor';

interface FormEngineEditorClientProps {
  formUid: string;
}

/** Resolves the form, then mounts the editor. */
export function FormEngineEditorClient({ formUid }: FormEngineEditorClientProps) {
  const t = useTranslations('formEngine.editor');
  const query = useWorkbenchForm(formUid);

  return (
    <>
      <p style={styles.crumb}>
        <Link href="/admin/form-engine">{t('breadcrumbRoot')}</Link>
        {' / '}
        <Link href="/admin/form-engine/workbench">{t('breadcrumbWorkbench')}</Link>
        {' / '}
        {t('breadcrumbEditor')}
      </p>

      {query.isPending ? (
        <div style={styles.center}>
          <ProgressSpinner style={{ width: 40, height: 40 }} strokeWidth="4" />
        </div>
      ) : query.isError ? (
        <Message severity="error" text={t('loadError')} />
      ) : query.data ? (
        <FormEngineEditor form={query.data} />
      ) : null}
    </>
  );
}

const styles: Record<string, React.CSSProperties> = {
  crumb: { margin: '0 0 16px', fontSize: 13, color: 'var(--color-muted)' },
  center: { display: 'flex', justifyContent: 'center', padding: 48 },
};
