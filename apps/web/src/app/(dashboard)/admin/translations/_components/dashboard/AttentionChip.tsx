'use client';

import { useState, type CSSProperties } from 'react';

export type AttentionType = 'danger' | 'warning' | 'ai' | 'info';

const CHIP_CFG: Record<AttentionType, { bg: string; text: string; dot: string }> = {
  danger: { bg: '#fef2f2', text: '#b91c1c', dot: '#ef4444' },
  warning: { bg: '#fffbeb', text: '#92400e', dot: '#f59e0b' },
  ai: { bg: '#faf5ff', text: '#6d28d9', dot: '#7c3aed' },
  info: { bg: '#eff6ff', text: '#1e40af', dot: '#3b82f6' },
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
    background: hover ? cfg.bg : '#fff',
    border: `1.5px solid ${hover ? cfg.dot : '#e2e8f0'}`,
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
