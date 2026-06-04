'use client';

import { Icon } from '../alerts/Icon';

// EmptyState — centered icon circle + title + sub + optional primary CTA.
// Uses the shared `.g-empty` classes. Copy is passed in (translated by caller).
export interface EmptyStateProps {
  icon?: string;
  title: string;
  sub?: string;
  cta?: { label: string; icon?: string; onClick?: () => void };
}

export function EmptyState({ icon = 'inbox', title, sub, cta }: EmptyStateProps) {
  return (
    <div className="g-empty">
      <div className="g-empty-ico">
        <Icon name={icon} size={26} />
      </div>
      <div className="g-empty-title">{title}</div>
      {sub && <p className="g-empty-sub">{sub}</p>}
      {cta && (
        <button type="button" className="g-btn g-btn-primary" onClick={cta.onClick}>
          {cta.icon && <Icon name={cta.icon} size={15} />}
          {cta.label}
        </button>
      )}
    </div>
  );
}
