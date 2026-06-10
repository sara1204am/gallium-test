'use client';

import { Icon, type IconName } from './Icons';

export interface MHeaderProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  /** Zero-based step index — when provided renders "Step N of M" eyebrow. */
  step?: number;
  totalSteps?: number;
  /** Optional leading icon, rendered in a tinted square tile (prototype Modal). */
  icon?: IconName;
  /** Tint color for the icon tile. Defaults to the accent color. */
  iconTone?: string;
}

/**
 * Modal header matching tm-modals.jsx's `Modal` shell (modals.jsx lines
 * 13–22): an optional tinted icon tile, the title + subtitle, and a close
 * button. Supports an optional "Step N of M" eyebrow above the title.
 */
export function MHeader({
  title,
  subtitle,
  onClose,
  step,
  totalSteps,
  icon,
  iconTone = 'var(--tm-accent)',
}: MHeaderProps) {
  return (
    <div
      style={{
        padding: '18px 22px',
        borderBottom: '1px solid var(--tm-border)',
        display: 'flex',
        alignItems: 'center',
        gap: 13,
        flexShrink: 0,
      }}
    >
      {icon && (
        <div
          style={{
            width: 38,
            height: 38,
            borderRadius: 10,
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: `color-mix(in srgb, ${iconTone} 12%, transparent)`,
            color: iconTone,
          }}
        >
          <Icon name={icon} size={20} color={iconTone} />
        </div>
      )}
      <div style={{ flex: 1, minWidth: 0 }}>
        {step !== undefined && totalSteps !== undefined && (
          <div
            style={{
              fontSize: 11,
              fontWeight: 600,
              color: 'var(--tm-text-3)',
              letterSpacing: '0.05em',
              textTransform: 'uppercase',
              marginBottom: 4,
            }}
          >
            Step {step + 1} of {totalSteps}
          </div>
        )}
        <div
          style={{
            fontSize: 16.5,
            fontWeight: 700,
            color: 'var(--tm-text)',
          }}
        >
          {title}
        </div>
        {subtitle && (
          <div
            style={{
              fontSize: 13,
              color: 'var(--tm-text-2)',
              marginTop: 2,
            }}
          >
            {subtitle}
          </div>
        )}
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        style={{
          width: 36,
          height: 36,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          border: 'none',
          borderRadius: 9,
          background: 'transparent',
          cursor: 'pointer',
          flexShrink: 0,
          marginLeft: 8,
          color: 'var(--tm-text-2)',
        }}
      >
        <Icon name="x" size={19} color="var(--tm-text-2)" />
      </button>
    </div>
  );
}
