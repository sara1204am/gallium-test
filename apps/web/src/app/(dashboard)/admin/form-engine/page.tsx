// TODO(form-redesign): placeholder dashboard page. The section chrome
// (breadcrumb + title + sub-nav) is provided by `layout.tsx`; the real
// /admin/form-engine dashboard is assembled in the next phase. This body just
// fills the content area below the chrome until then.
import { getTranslations } from 'next-intl/server';

export default async function AdminFormEnginePage() {
  const t = await getTranslations('common');
  return (
    <div style={styles.panel}>
      <i className="pi pi-th-large" style={styles.icon} aria-hidden />
      <p style={styles.sub}>{t('underReconstruction')}</p>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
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
  sub: { margin: 0, fontSize: 14, color: 'var(--color-muted)', maxWidth: 420 },
};
