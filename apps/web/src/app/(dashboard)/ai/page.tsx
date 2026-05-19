import { getTranslations } from 'next-intl/server';
import { AIGate } from '@/components/AIGate';
import { AiAgentChat } from '@/components/AiAgentChat';

export const dynamic = 'force-dynamic';

export default async function AiAgentPage() {
  const t = await getTranslations('dashboardPages');
  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <h1 style={styles.title}>{t('ai.title')}</h1>
        <p style={styles.caption}>
          {t('ai.caption')}
        </p>
      </header>
      <AIGate capability="ai.agent">
        <AiAgentChat />
      </AIGate>
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: { maxWidth: 800, margin: '0 auto', padding: '24px 24px 64px', height: '100%', display: 'flex', flexDirection: 'column' },
  header: { paddingBottom: 20, borderBottom: '1px solid var(--color-border)', marginBottom: 28 },
  title: { margin: 0, fontSize: 22, fontWeight: 600 },
  caption: { margin: '8px 0 0', color: 'var(--color-muted)', fontSize: 14 },
};
