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
    <div className="g-empty">
      <div className="g-empty-ico">
        <Icon name={icon} size={26} />
      </div>
      <h3 className="g-empty-title">{title}</h3>
      {description ? <p className="g-empty-sub">{description}</p> : null}
      {action ? <div>{action}</div> : null}
    </div>
  );
}
