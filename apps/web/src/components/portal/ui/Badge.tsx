// Badge — `.badge` pill (spec §3.4). 6 variants, optional leading 6px dot or
// 12px icon.
import { Icon } from './Icon';

export type BadgeVariant = 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'info';

export interface BadgeProps {
  variant?: BadgeVariant;
  dot?: boolean;
  icon?: string;
  children?: React.ReactNode;
}

export function Badge({ variant = 'neutral', dot, icon, children }: BadgeProps) {
  return (
    <span className={`badge badge-${variant}`}>
      {dot ? <span className="dot" /> : null}
      {icon ? <Icon name={icon} size={12} /> : null}
      {children}
    </span>
  );
}
