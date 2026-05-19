import { getTranslations } from 'next-intl/server';
import { SignupForm } from './signup-form';

export default async function SignupPage() {
  const t = await getTranslations('accessPages');
  return (
    <main style={styles.page}>
      <div style={styles.card}>
        <h1 style={styles.title}>{t('signup.title')}</h1>
        <SignupForm />
      </div>
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: { minHeight: '100vh', display: 'grid', placeItems: 'center', padding: '24px', background: '#f9fafb' },
  card: { width: '100%', maxWidth: 400, background: 'var(--color-bg)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow-sm)', padding: 24 },
  title: { margin: '0 0 16px', fontSize: 20, fontWeight: 600 },
};
