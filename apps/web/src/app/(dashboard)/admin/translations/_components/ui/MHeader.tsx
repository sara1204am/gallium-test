'use client';

import { Icon } from './Icons';

export interface MHeaderProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  /** Zero-based step index — when provided renders "Step N of M" eyebrow. */
  step?: number;
  totalSteps?: number;
}

/**
 * Modal header matching tm-modals.jsx lines 16–27. Includes optional Step
 * indicator above the title.
 */
export function MHeader({
  title,
  subtitle,
  onClose,
  step,
  totalSteps,
}: MHeaderProps) {
  return (
    <div
      style={{
        padding: '18px 22px 14px',
        borderBottom: '1px solid var(--tm-border)',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        flexShrink: 0,
      }}
    >
      <div>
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
            fontSize: 16,
            fontWeight: 700,
            color: 'var(--tm-text)',
          }}
        >
          {title}
        </div>
        {subtitle && (
          <div
            style={{
              fontSize: 12,
              color: 'var(--tm-text-3)',
              marginTop: 3,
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
          width: 28,
          height: 28,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          border: '1px solid var(--tm-border)',
          borderRadius: 6,
          background: '#fff',
          cursor: 'pointer',
          flexShrink: 0,
          marginLeft: 12,
        }}
      >
        <Icon name="x" size={14} color="var(--tm-text-3)" />
      </button>
    </div>
  );
}
