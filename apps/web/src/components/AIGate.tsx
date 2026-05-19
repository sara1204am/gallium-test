'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useAICapability } from '@/hooks/useAICapability';

interface Props {
  capability: string;
  children: ReactNode;
}

export function AIGate({ capability, children }: Props) {
  const { enabled, visibility } = useAICapability(capability);

  if (enabled) return <>{children}</>;
  if (visibility === 'hidden') return null;

  // visibility === 'disabled-message'
  return <AILockedState />;
}

function AILockedState() {
  const t = useTranslations('aiGate');
  return (
    <div style={styles.root} title={t('lockedText')}>
      <span style={styles.icon}>🔒</span>
      <p style={styles.text}>{t('lockedText')}</p>
      <p style={styles.sub}>{t('lockedSub')}</p>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  root: { display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '32px 24px', border: '1px dashed var(--color-border)', borderRadius: 'var(--radius)', color: 'var(--color-muted)', textAlign: 'center', cursor: 'default' },
  icon: { fontSize: 24, lineHeight: 1 },
  text: { margin: 0, fontSize: 14, fontWeight: 500, color: 'var(--color-fg)' },
  sub: { margin: 0, fontSize: 13 },
};
