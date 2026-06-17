import type { CSSProperties } from 'react';

const THUMBS: Record<string, { strips: CSSProperties[] }> = {
  'split-card': {
    strips: [
      { position: 'absolute', left: 0, top: 0, width: '40%', height: '100%', background: 'linear-gradient(150deg,#2563eb,#172554)' },
      { position: 'absolute', left: '48%', top: '38%', width: '30%', height: 24, background: '#fff', border: '1px solid #94a3b8', borderRadius: 2 },
    ],
  },
  'centered-card': {
    strips: [
      { position: 'absolute', inset: 0, background: 'linear-gradient(150deg,#2563eb,#172554)' },
      { position: 'absolute', left: '30%', top: '25%', width: '40%', height: '50%', background: '#fff', borderRadius: 4 },
    ],
  },
};

export interface PortalLayoutCardProps {
  id: 'split-card' | 'centered-card';
  label: string;
  active: boolean;
  onSelect: () => void;
}

export function PortalLayoutCard({ id, label, active, onSelect }: PortalLayoutCardProps) {
  return (
    <button
      type="button"
      onClick={onSelect}
      style={{
        border: `2px solid ${active ? 'var(--color-primary)' : 'var(--color-border)'}`,
        borderRadius: 8,
        padding: 10,
        background: 'var(--color-bg)',
        cursor: 'pointer',
        boxShadow: active ? '0 0 0 3px rgba(37,99,235,0.20)' : 'none',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        alignItems: 'stretch',
      }}
    >
      <div style={{ position: 'relative', height: 70, background: '#f1f5f9', borderRadius: 4, overflow: 'hidden' }}>
        {(THUMBS[id]?.strips ?? []).map((s, i) => <div key={i} style={s} />)}
      </div>
      <span style={{ fontSize: 12, fontWeight: 500 }}>{label}</span>
    </button>
  );
}
