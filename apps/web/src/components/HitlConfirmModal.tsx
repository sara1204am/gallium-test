'use client';

import { useTranslations } from 'next-intl';
import type { AgentHitlRequiredEvent } from '@ga10/shared/types/ws-events';
import { AppDialog } from '@/components/ui/AppDialog';

interface Props {
  event: AgentHitlRequiredEvent;
  onConfirm: () => void;
  onCancel: () => void;
}

export function HitlConfirmModal({ event, onConfirm, onCancel }: Props) {
  const t = useTranslations('hitl');
  return (
    <AppDialog visible onHide={onCancel} header={t('title')} style={{ width: 460 }}>
      <p style={{ margin: '0 0 12px', fontSize: 14 }}>{t('irreversibleIntro')}</p>
      <div
        style={{
          background: 'var(--color-muted-bg)',
          borderRadius: 6,
          padding: '10px 14px',
          marginBottom: 12,
        }}
      >
        <strong>{event.toolName}</strong>
        {Object.keys(event.args).length > 0 && (
          <pre
            style={{ margin: '8px 0 0', fontSize: 12, overflowX: 'auto' }}
          >
            {JSON.stringify(event.args, null, 2)}
          </pre>
        )}
      </div>
      <p style={{ margin: '0 0 20px', fontSize: 13, color: 'var(--color-warning, #b45309)' }}>
        {t('cannotUndo')}
      </p>
      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
        <button
          type="button"
          onClick={onCancel}
          style={{
            padding: '8px 16px',
            borderRadius: 6,
            border: '1px solid var(--color-border)',
            background: 'transparent',
            cursor: 'pointer',
            fontSize: 14,
          }}
        >
          {t('cancel')}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          style={{
            padding: '8px 16px',
            borderRadius: 6,
            border: 'none',
            background: 'var(--color-danger, #dc2626)',
            color: '#fff',
            cursor: 'pointer',
            fontSize: 14,
            fontWeight: 500,
          }}
        >
          {t('confirm')}
        </button>
      </div>
    </AppDialog>
  );
}
