// `EmptyState` — centered icon + title + optional description + optional action.
//
// All copy is supplied by the caller (already translated); the primitive holds
// no hardcoded user-facing strings.
import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

export interface EmptyStateProps {
  /** Icon shown in the tinted badge. Defaults to `folder`. */
  icon?: IconName;
  /** Title line (translated by the caller). */
  title: string;
  /** Optional supporting description (translated by the caller). */
  description?: string;
  /** Optional action node (e.g. a Button). */
  action?: ReactNode;
}

export function EmptyState({ icon = 'folder', title, description, action }: EmptyStateProps) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '60px 24px',
        gap: 12,
      }}
    >
      <div
        style={{
          width: 60,
          height: 60,
          borderRadius: 14,
          background: 'var(--lib-accent-surf)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name={icon} size={26} color="var(--lib-accent)" />
      </div>
      <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--lib-fg)' }}>{title}</h3>
      {description ? (
        <p
          style={{
            margin: 0,
            fontSize: 13,
            color: 'var(--lib-fg-muted)',
            textAlign: 'center',
            maxWidth: 320,
            lineHeight: 1.6,
          }}
        >
          {description}
        </p>
      ) : null}
      {action ? <div style={{ marginTop: 6 }}>{action}</div> : null}
    </div>
  );
}
