'use client';

import type { ReactNode } from 'react';

interface PresetLogoCardProps {
  id: string;
  label: string;
  mark: ReactNode;
  active: boolean;
  disabled: boolean;
  onSelect: () => void;
}

export function PresetLogoCard({ id: _id, label, mark, active, disabled, onSelect }: PresetLogoCardProps) {
  return (
    <button
      type="button"
      onClick={disabled ? undefined : onSelect}
      style={{
        position: 'relative', padding: '14px 8px', borderRadius: 10,
        border: `2px solid ${active ? 'var(--color-primary)' : 'var(--color-border)'}`,
        boxShadow: active ? '0 0 0 3px rgba(37,99,235,0.20)' : 'none',
        background: 'var(--color-bg)', opacity: disabled ? 0.38 : 1,
        cursor: disabled ? 'not-allowed' : 'pointer',
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8,
      }}
    >
      {mark}
      <span style={{ fontSize: 11, color: 'var(--color-muted)' }}>{label}</span>
      {active && (
        <span style={{
          position: 'absolute', top: 6, right: 6, width: 16, height: 16, borderRadius: 8,
          background: 'var(--color-primary)', color: '#fff',
          display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10,
        }}>✓</span>
      )}
    </button>
  );
}

export const PRESET_MARKS = {
  filled: (
    <div style={{ width: 48, height: 48, background: '#2563eb', color: '#fff', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}>G</div>
  ),
  outline: (
    <div style={{ width: 48, height: 48, border: '2px solid #2563eb', color: '#2563eb', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}>G</div>
  ),
  gradient: (
    <div style={{ width: 48, height: 48, background: 'linear-gradient(135deg,#2563eb,#7c3aed)', color: '#fff', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}>G</div>
  ),
  mono: (
    <div style={{ width: 48, height: 48, background: '#1e293b', color: '#fff', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}>G</div>
  ),
  rounded: (
    <div style={{ width: 48, height: 48, background: '#eff6ff', border: '2px solid #2563eb', color: '#2563eb', borderRadius: 24, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}>G</div>
  ),
  sharp: (
    <div style={{ width: 48, height: 48, background: '#0f172a', color: '#38bdf8', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, position: 'relative' }}>
      G<span style={{ position: 'absolute', top: 4, right: 4, width: 5, height: 5, background: '#2563eb' }} />
    </div>
  ),
} as const;
