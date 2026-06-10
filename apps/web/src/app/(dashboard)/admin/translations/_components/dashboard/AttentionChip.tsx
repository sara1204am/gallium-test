'use client';

import { useState, type CSSProperties } from 'react';

export type AttentionType = 'danger' | 'warning' | 'ai' | 'info';

// Token-based palette mirroring the prototype `Chip` tones (ui.jsx lines
// 140-161). No raw hex — every colour resolves to a `--tm-*` token.
const CHIP_CFG: Record<AttentionType, { tint: string; text: string; dot: string }> = {
  danger: { tint: 'var(--tm-danger-light)', text: 'var(--tm-danger)', dot: 'var(--tm-danger)' },
  warning: { tint: 'var(--tm-warning-light)', text: 'var(--tm-warning)', dot: 'var(--tm-warning)' },
  ai: { tint: 'var(--tm-ai-light)', text: 'var(--tm-ai)', dot: 'var(--tm-ai)' },
  info: { tint: 'var(--tm-info-light)', text: 'var(--tm-info)', dot: 'var(--tm-info)' },
};

export interface AttentionChipProps {
  label: string;
  type: AttentionType;
  onClick?: () => void;
}

export function AttentionChip({ label, type, onClick }: AttentionChipProps) {
  const cfg = CHIP_CFG[type];
  const [hover, setHover] = useState(false);
  const style: CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    padding: '5px 11px',
    borderRadius: 99,
    flexShrink: 0,
    background: hover ? cfg.tint : 'var(--tm-surface)',
    border: `1.5px solid ${hover ? cfg.dot : 'var(--tm-border)'}`,
    cursor: 'pointer',
    transition: 'all 0.15s',
    fontSize: 12,
    fontWeight: 500,
    color: hover ? cfg.text : 'var(--tm-text-2)',
    fontFamily: 'var(--tm-font)',
  };
  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={style}
    >
      <span
        aria-hidden
        style={{
          width: 7,
          height: 7,
          borderRadius: '50%',
          background: cfg.dot,
          flexShrink: 0,
        }}
      />
      {label}
    </button>
  );
}
