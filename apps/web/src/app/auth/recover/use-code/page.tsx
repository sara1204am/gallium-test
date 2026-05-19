import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { UseCodeForm } from './use-code-form';

export default async function UseCodePage() {
  const t = await getTranslations('accessPages');
  return (
    <main style={styles.page}>
      <div style={styles.card}>
        <h1 style={styles.title}>{t('useCode.title')}</h1>
        <p style={styles.caption}>{t('useCode.caption')}</p>
        <UseCodeForm />
        <hr style={styles.divider} />
        <p style={styles.smallText}>
          {t('useCode.noCode')}{' '}
          <Link href="/auth/recover">{t('useCode.requestMagicLink')}</Link>.
        </p>
        <p style={styles.smallText}>
          <Link href="/login">{t('useCode.backToSignIn')}</Link>
        </p>
      </div>
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: { minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24, background: '#f9fafb' },
  card: {
    width: '100%',
    maxWidth: 420,
    background: 'var(--color-bg)',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    boxShadow: 'var(--shadow-sm)',
    padding: 24,
    display: 'flex',
    flexDirection: 'column',
    gap: 12,
  },
  title: { margin: 0, fontSize: 20, fontWeight: 600 },
  caption: { margin: 0, color: 'var(--color-muted)', fontSize: 14 },
  divider: { border: 0, borderTop: '1px solid var(--color-border)', margin: '8px 0' },
  smallText: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
};
