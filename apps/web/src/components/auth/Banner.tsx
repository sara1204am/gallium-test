import type { ReactNode } from 'react';
import { Icon } from './Icon';

export type BannerKind = 'error' | 'success' | 'info' | 'warning';

interface BannerProps {
  kind?: BannerKind;
  title?: ReactNode;
  children: ReactNode;
  cta?: ReactNode;
}

/** Inline form banner — error/success/info/warning. `role="alert"`. */
export function Banner({ kind = 'error', title, children, cta }: BannerProps) {
  const iconName =
    kind === 'success' ? 'check' : kind === 'info' ? 'info' : kind === 'warning' ? 'warning' : 'alert';
  return (
    <div className={`banner banner-${kind}`} role="alert" aria-live="assertive">
      <span className="b-icon">
        <Icon name={iconName} size={18} />
      </span>
      <div className="b-body">
        {title && <div className="b-title">{title}</div>}
        <div>{children}</div>
        {cta && <div className="b-cta">{cta}</div>}
      </div>
    </div>
  );
}
