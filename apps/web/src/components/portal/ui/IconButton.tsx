// IconButton — `.icon-btn` square button (40×40) with an optional red count
// badge (spec §3.4). `label` feeds both `aria-label` and `title`.
import { forwardRef } from 'react';
import { Icon } from './Icon';

export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icon: string;
  size?: number;
  /** Accessible label (also used as the native tooltip). */
  label?: string;
  /** Optional count rendered in a small red pill (e.g. unread notifications). */
  badge?: number | string;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { icon, size = 20, label, badge, className = '', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      className={`icon-btn ${className}`.trim()}
      aria-label={label}
      title={label}
      {...rest}
    >
      <Icon name={icon} size={size} />
      {badge != null ? (
        <span
          style={{
            position: 'absolute',
            top: 6,
            right: 6,
            minWidth: 16,
            height: 16,
            padding: '0 4px',
            borderRadius: 999,
            background: 'var(--danger)',
            color: '#fff',
            fontSize: 10,
            fontWeight: 700,
            display: 'grid',
            placeItems: 'center',
            lineHeight: 1,
          }}
        >
          {badge}
        </span>
      ) : null}
    </button>
  );
});
