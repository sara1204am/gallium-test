import { Icon } from './Icons';

export type AIBadgeSize = 'sm' | 'md';

export interface AIBadgeProps {
  size?: AIBadgeSize;
  /**
   * Optional 0-1 confidence score. Per FR-UX-14 the background tints by
   * confidence threshold (>0.85 success, 0.60–0.85 warning, <0.60 danger).
   * When undefined the violet AI palette from the prototype is used.
   */
  confidence?: number;
}

interface Palette {
  bg: string;
  fg: string;
  border: string;
}

function paletteFor(confidence: number | undefined): Palette {
  if (confidence == null) {
    // tm-components.jsx lines 87–101 — violet AI palette.
    return {
      bg: 'var(--tm-ai-light)',
      fg: 'var(--tm-ai)',
      border: 'rgba(124,58,237,0.2)',
    };
  }
  if (confidence >= 0.85) {
    return {
      bg: 'var(--tm-success-light)',
      fg: 'var(--tm-success)',
      border: 'rgba(22,163,74,0.25)',
    };
  }
  if (confidence >= 0.6) {
    return {
      bg: 'var(--tm-warning-light)',
      fg: 'var(--tm-warning)',
      border: 'rgba(180,83,9,0.25)',
    };
  }
  return {
    bg: 'var(--tm-danger-light)',
    fg: 'var(--tm-danger)',
    border: 'rgba(220,38,38,0.25)',
  };
}

export function AIBadge({ size = 'sm', confidence }: AIBadgeProps) {
  const p = paletteFor(confidence);
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 2,
        padding: size === 'sm' ? '1px 5px' : '2px 7px',
        borderRadius: 99,
        fontSize: size === 'sm' ? 9 : 10,
        fontWeight: 700,
        letterSpacing: '0.04em',
        background: p.bg,
        color: p.fg,
        border: `1px solid ${p.border}`,
        whiteSpace: 'nowrap',
        fontFamily: 'var(--tm-font)',
      }}
    >
      <Icon name="sparkles" size={size === 'sm' ? 8 : 9} color={p.fg} />
      AI
      {confidence != null && (
        <span
          style={{
            marginLeft: 3,
            opacity: 0.85,
            fontWeight: 500,
          }}
        >
          · {Math.round(confidence * 100)}%
        </span>
      )}
    </span>
  );
}
