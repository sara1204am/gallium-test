import type { ReactNode } from 'react';
import { Icon, type IconName } from '../ui';

export interface EmptyStateProps {
  icon: IconName;
  title: string;
  message: string;
  action?: ReactNode;
}

export function EmptyState({ icon, title, message, action }: EmptyStateProps) {
  return (
    <div
      style={{
        padding: 40,
        textAlign: 'center',
        color: 'var(--tm-text-3)',
        fontFamily: 'var(--tm-font)',
      }}
    >
      <div
        style={{
          width: 48,
          height: 48,
          borderRadius: '50%',
          background: 'var(--tm-accent-light)',
          color: 'var(--tm-accent)',
          margin: '0 auto 12px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name={icon} size={22} color="currentColor" />
      </div>
      <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--tm-text)', marginBottom: 6 }}>{title}</div>
      <div style={{ fontSize: 13, maxWidth: 360, margin: '0 auto' }}>{message}</div>
      {action && <div style={{ marginTop: 14 }}>{action}</div>}
    </div>
  );
}
