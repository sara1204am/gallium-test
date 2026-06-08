'use client';

import type { CSSProperties } from 'react';

const THUMBS: Record<string, { strips: CSSProperties[] }> = {
  'split-left': {
    strips: [
      { position: 'absolute', left: 0, top: 0, width: '60%', height: '100%', background: '#cbd5e1' },
      { position: 'absolute', right: 6, top: '40%', width: '32%', height: 18, background: '#fff', border: '1px solid #94a3b8', borderRadius: 2 },
    ],
  },
  'split-right': {
    strips: [
      { position: 'absolute', right: 0, top: 0, width: '60%', height: '100%', background: '#cbd5e1' },
      { position: 'absolute', left: 6, top: '40%', width: '32%', height: 18, background: '#fff', border: '1px solid #94a3b8', borderRadius: 2 },
    ],
  },
  'fullbg-modal': {
    strips: [
      { position: 'absolute', inset: 0, background: 'linear-gradient(135deg,#64748b,#94a3b8)' },
      { position: 'absolute', left: '25%', top: '25%', width: '50%', height: '50%', background: 'rgba(255,255,255,0.85)', borderRadius: 4 },
    ],
  },
  'solid-color-modal': {
    strips: [
      { position: 'absolute', inset: 0, background: '#2563eb' },
      { position: 'absolute', left: '25%', top: '25%', width: '50%', height: '50%', background: '#fff', borderRadius: 4 },
    ],
  },
};

export function LayoutCard({
  id,
  label,
  active,
  onSelect,
}: {
  id: string;
  label: string;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      style={{
        border: `2px solid ${active ? 'var(--color-primary)' : 'var(--color-border)'}`,
        borderRadius: 8, padding: 10, background: 'var(--color-bg)', cursor: 'pointer',
        boxShadow: active ? '0 0 0 3px rgba(37,99,235,0.20)' : 'none',
        display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'stretch',
      }}
    >
      <div style={{ position: 'relative', height: 70, background: '#f1f5f9', borderRadius: 4, overflow: 'hidden' }}>
        {(THUMBS[id]?.strips ?? []).map((s, i) => <div key={i} style={s} />)}
      </div>
      <span style={{ fontSize: 12, fontWeight: 500 }}>{label}</span>
    </button>
  );
}
