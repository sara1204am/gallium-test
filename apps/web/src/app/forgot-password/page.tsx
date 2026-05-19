import { getTranslations } from 'next-intl/server';
import { ForgotForm } from './forgot-form';

export default async function ForgotPasswordPage() {
  const t = await getTranslations('accessPages');
  return (
    <main style={styles.page}>
      <div style={styles.card}>
        <h1 style={styles.title}>{t('forgotPassword.title')}</h1>
        <p style={styles.sub}>{t('forgotPassword.subtitle')}</p>
        <ForgotForm />
      </div>
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: { minHeight: '100vh', display: 'grid', placeItems: 'center', padding: '24px', background: '#f9fafb' },
  card: { width: '100%', maxWidth: 360, background: 'var(--color-bg)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow-sm)', padding: 24 },
  title: { margin: '0 0 6px', fontSize: 20, fontWeight: 600 },
  sub: { margin: '0 0 16px', fontSize: 14, color: 'var(--color-muted)' },
};
