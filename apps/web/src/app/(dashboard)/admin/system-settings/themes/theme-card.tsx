'use client';

interface ThemeCardProps {
  id: string;
  label: string;
  colors: {
    primary: string;
    primaryFg: string;
    bg: string;
    fg: string;
    border: string;
    muted: string;
    danger: string;
  };
  active: boolean;
  onSelect: () => void;
  setDefaultLabel: string;
  defaultLabel: string;
}

export function ThemeCard({
  id: _id,
  label,
  colors,
  active,
  onSelect,
  setDefaultLabel,
  defaultLabel,
}: ThemeCardProps) {
  return (
    <div
      style={{
        border: `2px solid ${active ? 'var(--color-primary)' : 'var(--color-border)'}`,
        borderRadius: 10,
        background: 'var(--color-bg)',
        boxShadow: active ? `0 0 0 3px ${colors.primary}22` : 'none',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Mini preview 118px */}
      <div style={{ height: 118, padding: 8, background: colors.bg, display: 'flex', gap: 4 }}>
        <div style={{ width: 22, background: colors.primary, borderRadius: 4, padding: '6px 3px', display: 'flex', flexDirection: 'column', gap: 3 }}>
          <div style={{ height: 3, width: '70%', background: `${colors.primaryFg}55`, borderRadius: 1 }} />
          <div style={{ height: 3, width: '55%', background: `${colors.primaryFg}55`, borderRadius: 1 }} />
        </div>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ height: 12, background: colors.bg, borderBottom: `1px solid ${colors.border}` }} />
          <div style={{ flex: 1, padding: 6, display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ height: 4, width: '60%', background: `${colors.fg}33`, borderRadius: 2 }} />
            <div style={{ height: 4, width: '40%', background: `${colors.fg}22`, borderRadius: 2 }} />
            <div style={{ marginTop: 6, height: 14, width: 40, background: colors.primary, borderRadius: 4 }} />
          </div>
        </div>
      </div>
      {/* 7 swatches strip */}
      <div style={{ display: 'flex', height: 6 }}>
        {[colors.primary, colors.primaryFg, colors.bg, colors.fg, colors.border, colors.muted, colors.danger].map((c, i) => (
          <div key={i} style={{ flex: 1, background: c }} />
        ))}
      </div>
      {/* Footer */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px' }}>
        <span style={{ fontSize: 12, fontWeight: 600 }}>{label}</span>
        <button
          type="button"
          onClick={onSelect}
          aria-pressed={active}
          style={{
            padding: '5px 12px', fontSize: 11, borderRadius: 4, cursor: 'pointer',
            background: active ? 'var(--color-primary)' : 'transparent',
            color: active ? 'var(--color-primary-fg)' : 'var(--color-primary)',
            border: '1px solid var(--color-primary)',
          }}
        >
          {active ? defaultLabel : setDefaultLabel}
        </button>
      </div>
      <div style={{ height: 3, background: 'var(--color-primary)' }} />
    </div>
  );
}
