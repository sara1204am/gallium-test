import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { ResetForm } from './reset-form';

export default async function ResetPasswordPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const t = await getTranslations('accessPages');
  return (
    <main style={styles.page}>
      <div style={styles.card}>
        <h1 style={styles.title}>{t('resetPassword.title')}</h1>
        <ResetForm token={token} />
        <p style={styles.footer}>
          {t('resetPassword.linkExpired')}{' '}
          <Link href="/forgot-password">{t('resetPassword.requestNew')}</Link>.
        </p>
      </div>
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: { minHeight: '100vh', display: 'grid', placeItems: 'center', padding: '24px', background: '#f9fafb' },
  card: { width: '100%', maxWidth: 360, background: 'var(--color-bg)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow-sm)', padding: 24 },
  title: { margin: '0 0 16px', fontSize: 20, fontWeight: 600 },
  footer: { textAlign: 'center', color: 'var(--color-muted)', fontSize: 13, marginTop: 16 },
};
