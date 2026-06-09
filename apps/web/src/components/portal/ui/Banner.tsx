// Banner — soft-tinted inline block (`.banner`, spec §3.4). Leading icon is
// derived from the variant unless overridden; optional trailing action.
import { Icon } from './Icon';

export type BannerVariant = 'info' | 'warning' | 'danger';

const DEFAULT_ICON: Record<BannerVariant, string> = {
  warning: 'alertTri',
  danger: 'alertCircle',
  info: 'info',
};

export interface BannerProps {
  variant?: BannerVariant;
  icon?: string;
  action?: React.ReactNode;
  children?: React.ReactNode;
}

export function Banner({ variant = 'info', icon, action, children }: BannerProps) {
  const ic = icon || DEFAULT_ICON[variant];
  return (
    <div className={`banner banner-${variant}`}>
      <Icon name={ic} size={18} style={{ marginTop: 1 }} />
      <div style={{ flex: 1 }}>{children}</div>
      {action || null}
    </div>
  );
}
