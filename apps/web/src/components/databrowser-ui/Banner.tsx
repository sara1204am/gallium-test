'use client';

import type { ReactNode } from 'react';
import { Icon } from '../alerts/Icon';

// Banner — inline notice (warning default, or info). Used for the offline
// state. Icon + bold title + optional sub + optional trailing actions.
export interface BannerProps {
  icon?: string;
  title: string;
  sub?: string;
  actions?: ReactNode;
  tone?: 'warning' | 'info';
}

export function Banner({ icon = 'info', title, sub, actions, tone = 'warning' }: BannerProps) {
  const toneStyle =
    tone === 'info'
      ? { background: 'var(--g-primary-soft)', borderColor: 'var(--g-primary-soft-2)' }
      : { background: 'var(--g-type-warning-bg)', borderColor: 'var(--g-warn)' };
  return (
    <div className="g-banner" style={toneStyle}>
      <Icon name={icon} size={19} style={{ color: tone === 'info' ? 'var(--g-primary)' : 'var(--g-warn)' }} />
      <div style={{ flex: '1 1 auto' }}>
        <span className="g-banner-title">{title}</span>
        {sub && (
          <span className="g-banner-sub" style={{ marginInlineStart: 8 }}>
            {sub}
          </span>
        )}
      </div>
      {actions}
    </div>
  );
}
