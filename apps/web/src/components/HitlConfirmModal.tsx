'use client';

import type { AgentHitlRequiredEvent } from '@ga10/shared/types/ws-events';

interface Props {
  event: AgentHitlRequiredEvent;
  onConfirm: () => void;
  onCancel: () => void;
}

export function HitlConfirmModal({ event, onConfirm, onCancel }: Props) {
  return (
    <div style={styles.backdrop}>
      <div role="dialog" aria-modal="true" aria-labelledby="hitl-title" style={styles.modal}>
        <h2 id="hitl-title" style={styles.title}>Confirm Action</h2>
        <p style={styles.body}>
          The AI wants to run an irreversible action:
        </p>
        <div style={styles.toolBox}>
          <strong>{event.toolName}</strong>
          {Object.keys(event.args).length > 0 && (
            <pre style={styles.args}>{JSON.stringify(event.args, null, 2)}</pre>
          )}
        </div>
        <p style={styles.warning}>This action cannot be undone. Are you sure?</p>
        <div style={styles.actions}>
          <button type="button" onClick={onCancel} style={styles.cancelBtn}>
            Cancel
          </button>
          <button type="button" onClick={onConfirm} style={styles.confirmBtn}>
            Confirm
          </button>
        </div>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  backdrop: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 },
  modal: { background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: 24, maxWidth: 460, width: '90%' },
  title: { margin: '0 0 12px', fontSize: 18, fontWeight: 600 },
  body: { margin: '0 0 12px', fontSize: 14 },
  toolBox: { background: 'var(--color-muted-bg)', borderRadius: 6, padding: '10px 14px', marginBottom: 12 },
  args: { margin: '8px 0 0', fontSize: 12, overflowX: 'auto' },
  warning: { margin: '0 0 20px', fontSize: 13, color: 'var(--color-warning, #b45309)' },
  actions: { display: 'flex', gap: 10, justifyContent: 'flex-end' },
  cancelBtn: { padding: '8px 16px', borderRadius: 6, border: '1px solid var(--color-border)', background: 'transparent', cursor: 'pointer', fontSize: 14 },
  confirmBtn: { padding: '8px 16px', borderRadius: 6, border: 'none', background: 'var(--color-danger, #dc2626)', color: '#fff', cursor: 'pointer', fontSize: 14, fontWeight: 500 },
};
