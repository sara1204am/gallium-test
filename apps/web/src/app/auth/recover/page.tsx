import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { RecoverForm } from './recover-form';

export default async function RecoverPage() {
  const t = await getTranslations('accessPages');
  return (
    <main style={styles.page}>
      <div style={styles.card}>
        <h1 style={styles.title}>{t('recover.title')}</h1>
        <p style={styles.caption}>{t('recover.caption')}</p>
        <RecoverForm />
        <hr style={styles.divider} />
        <p style={styles.smallText}>
          {t('recover.haveCode')}{' '}
          <Link href="/auth/recover/use-code">{t('recover.useCodeHere')}</Link>.
        </p>
        <p style={styles.smallText}>
          <Link href="/login">{t('recover.backToSignIn')}</Link>
        </p>
      </div>
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    minHeight: '100vh',
    display: 'grid',
    placeItems: 'center',
    padding: 24,
    background: '#f9fafb',
  },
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
