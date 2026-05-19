import { getTranslations } from 'next-intl/server';
import { LoginForm } from './login-form';
import { LanguageSelector } from '@/components/LanguageSelector';

export const dynamic = 'force-dynamic';

export default async function PortalLoginPage() {
  const t = await getTranslations('accessPages');
  return (
    <main style={styles.page}>
      {/* Language selector — top-right corner */}
      <div style={styles.langSelector}>
        <LanguageSelector />
      </div>

      <div style={styles.card}>
        <h1 style={styles.title}>{t('portalLogin.title')}</h1>
        <p style={styles.lede}>{t('portalLogin.lede')}</p>
        <LoginForm />
      </div>
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    minHeight: '100vh',
    display: 'grid',
    placeItems: 'center',
    padding: '24px',
    background: '#f9fafb',
    position: 'relative',
  },
  langSelector: {
    position: 'fixed',
    top: 16,
    right: 16,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    background: 'var(--color-bg)',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    boxShadow: 'var(--shadow-sm)',
    padding: 24,
  },
  title: { margin: '0 0 8px', fontSize: 20, fontWeight: 600 },
  lede: { margin: '0 0 16px', color: 'var(--color-muted)', fontSize: 14 },
};
