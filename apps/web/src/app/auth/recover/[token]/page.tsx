import { CompleteRecoveryClient } from './complete-client';

export default async function RecoverTokenPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return (
    <main style={styles.page}>
      <div style={styles.card}>
        <CompleteRecoveryClient token={token} />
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
};
