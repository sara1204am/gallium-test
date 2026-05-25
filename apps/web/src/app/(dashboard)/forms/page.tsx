// TODO(form-redesign): placeholder page after Phase 0 teardown of the Forms runtime.
// The full /forms experience (list, fill, responses) is rebuilt in Phase 7.
import { getTranslations } from 'next-intl/server';
import { fullWidthPage } from '@/components/full-width-page';

export async function generateMetadata() {
  const t = await getTranslations('forms.list');
  return { title: t('title') };
}

export default async function FormsPage() {
  const t = await getTranslations('common');
  const tForms = await getTranslations('forms.list');
  return (
    <main style={styles.page}>
      <div style={styles.panel}>
        <i className="pi pi-file-edit" style={styles.icon} aria-hidden />
        <h1 style={styles.title}>{tForms('title')}</h1>
        <p style={styles.sub}>{t('underReconstruction')}</p>
      </div>
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: fullWidthPage,
  panel: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: '64px 24px',
    textAlign: 'center',
  },
  icon: { fontSize: 32, color: 'var(--color-muted)' },
  title: { margin: 0, fontSize: 22, fontWeight: 600 },
  sub: { margin: 0, fontSize: 14, color: 'var(--color-muted)', maxWidth: 420 },
};
