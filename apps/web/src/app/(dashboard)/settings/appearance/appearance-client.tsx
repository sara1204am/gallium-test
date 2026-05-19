'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { THEMES, applyTheme, readStoredTheme } from '@/lib/theme';
import type { ThemeColors, ThemeId, ThemeMode } from '@/lib/theme';
import { setPreference } from '@/lib/api/user';

// ── Mini UI preview (larger variant for settings page) ───────────────────────

/**
 * Renders a mini thumbnail of the app chrome using inline styles so every card
 * shows its own palette regardless of the active document theme.
 */
function MiniPreview({ c }: { c: ThemeColors }) {
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        background: c.bg,
        display: 'flex',
        overflow: 'hidden',
        borderRadius: 6,
        border: `1px solid ${c.border}`,
      }}
    >
      {/* Sidebar */}
      <div
        style={{
          width: 28,
          background: c.primary,
          flexShrink: 0,
          padding: '10px 5px',
          display: 'flex',
          flexDirection: 'column',
          gap: 5,
        }}
      >
        {([22, 16, 16, 16, 16] as const).map((w, i) => (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: static list
            key={i}
            style={{ height: 3, width: w, background: `${c.primaryFg}55`, borderRadius: 2 }}
          />
        ))}
      </div>

      {/* Main area */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        {/* Topbar */}
        <div
          style={{
            height: 16,
            background: c.surface,
            borderBottom: `1px solid ${c.border}`,
            display: 'flex',
            alignItems: 'center',
            paddingInline: 7,
            gap: 5,
          }}
        >
          <div style={{ height: 4, flex: 1, background: `${c.fg}22`, borderRadius: 2 }} />
          <div
            style={{
              width: 11,
              height: 11,
              borderRadius: '50%',
              background: `${c.primary}99`,
              flexShrink: 0,
            }}
          />
        </div>

        {/* Content */}
        <div style={{ flex: 1, padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ height: 4, width: '75%', background: `${c.fg}28`, borderRadius: 2 }} />
          <div style={{ height: 4, width: '55%', background: `${c.fg}1e`, borderRadius: 2 }} />
          <div style={{ height: 4, width: '65%', background: `${c.fg}1e`, borderRadius: 2 }} />
          <div style={{ height: 4, width: '40%', background: `${c.fg}18`, borderRadius: 2 }} />
          {/* Primary button */}
          <div style={{ marginTop: 6, height: 11, width: 38, background: c.primary, borderRadius: 4 }} />
        </div>
      </div>
    </div>
  );
}

// ── Checkmark badge ───────────────────────────────────────────────────────────

function CheckBadge({ color }: { color: string }) {
  return (
    <span
      style={{
        width: 18,
        height: 18,
        borderRadius: '50%',
        background: color,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
    >
      <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
        <path
          d="M2 5l2.5 2.5L8 3"
          stroke="white"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

// ── AppearanceClient ──────────────────────────────────────────────────────────

export function AppearanceClient() {
  const t = useTranslations('dashboardPages');
  const [active, setActive] = useState<ThemeId>('default');
  const [mode, setMode] = useState<ThemeMode>('light');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  // Hydrate from localStorage on mount
  useEffect(() => {
    const { id, mode: m } = readStoredTheme();
    setActive(id);
    setMode(m);
  }, []);

  async function onSelectTheme(id: ThemeId) {
    setActive(id);
    setSaved(false);
    applyTheme(id, mode);
    setSaving(true);
    try {
      await setPreference('theme', id);
      setSaved(true);
    } finally {
      setSaving(false);
    }
  }

  function onToggleMode(newMode: ThemeMode) {
    if (newMode === mode) return;
    setMode(newMode);
    setSaved(false);
    applyTheme(active, newMode);
    // mode is persisted to localStorage by applyTheme
  }

  return (
    <section style={s.section}>
      {/* ── Section header ─────────────────────────────────────────────────── */}
      <div style={s.header}>
        <div>
          <h2 style={s.h2}>{t('settings.appearance.themeTitle')}</h2>
          <p style={s.caption}>
            {t('settings.appearance.themeCaption')}
          </p>
        </div>

        {/* Light / Dark toggle */}
        <div style={s.modeToggle}>
          {(['light', 'dark'] as ThemeMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => onToggleMode(m)}
              aria-pressed={mode === m}
              style={{
                ...s.modeBtn,
                background: mode === m ? 'var(--color-bg)' : 'transparent',
                color: mode === m ? 'var(--color-fg)' : 'var(--color-muted)',
                boxShadow: mode === m ? '0 1px 4px rgba(0,0,0,0.12)' : 'none',
                fontWeight: mode === m ? 600 : 400,
              }}
            >
              {m === 'light' ? t('settings.appearance.modeLight') : t('settings.appearance.modeDark')}
            </button>
          ))}
        </div>
      </div>

      {/* ── Theme cards ────────────────────────────────────────────────────── */}
      <div style={s.grid}>
        {THEMES.map((theme) => {
          const colors = theme[mode];
          const isActive = active === theme.id;

          return (
            <button
              key={theme.id}
              type="button"
              onClick={() => onSelectTheme(theme.id)}
              aria-pressed={isActive}
              aria-label={t('settings.appearance.themeAriaLabel', { label: theme.label })}
              style={{
                ...s.card,
                border: `2px solid ${isActive ? colors.primary : 'var(--color-border)'}`,
                boxShadow: isActive ? `0 0 0 3px ${colors.primary}33` : 'none',
              }}
            >
              {/* Preview area */}
              <div style={s.previewWrap}>
                <MiniPreview c={colors} />
              </div>

              {/* Footer row */}
              <div style={s.cardFooter}>
                <span style={{ ...s.cardLabel, color: 'var(--color-fg)' }}>{theme.label}</span>
                {isActive ? (
                  <CheckBadge color={colors.primary} />
                ) : (
                  <span
                    style={{
                      width: 12,
                      height: 12,
                      borderRadius: '50%',
                      background: colors.primary,
                      flexShrink: 0,
                      opacity: 0.6,
                    }}
                  />
                )}
              </div>

              {/* Colour accent strip */}
              <div
                style={{
                  height: 4,
                  background: colors.primary,
                  borderRadius: '0 0 6px 6px',
                  marginTop: 4,
                }}
              />
            </button>
          );
        })}
      </div>

      {/* ── Status ─────────────────────────────────────────────────────────── */}
      <p style={s.status}>
        {saving && <span style={s.muted}>{t('settings.appearance.saving')}</span>}
        {saved && !saving && <span style={s.ok}>{t('settings.appearance.saved')}</span>}
      </p>
    </section>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────

const s: Record<string, React.CSSProperties> = {
  section: {
    padding: 24,
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    background: 'var(--color-bg)',
    display: 'flex',
    flexDirection: 'column',
    gap: 20,
  },
  header: {
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    flexWrap: 'wrap',
  },
  h2: { margin: 0, fontSize: 17, fontWeight: 600, color: 'var(--color-fg)' },
  caption: { margin: '4px 0 0', color: 'var(--color-muted)', fontSize: 14 },

  modeToggle: {
    display: 'flex',
    background: 'var(--color-muted-bg)',
    borderRadius: 8,
    padding: 3,
    gap: 2,
    flexShrink: 0,
  },
  modeBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: 5,
    padding: '5px 14px',
    borderRadius: 6,
    border: 'none',
    cursor: 'pointer',
    fontSize: 13,
    transition: 'all 0.15s',
  },

  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))',
    gap: 14,
  },
  card: {
    display: 'flex',
    flexDirection: 'column',
    borderRadius: 8,
    padding: '8px 8px 0',
    background: 'transparent',
    cursor: 'pointer',
    transition: 'border-color 0.15s, box-shadow 0.15s',
    outline: 'none',
    overflow: 'hidden',
  },
  previewWrap: {
    height: 110,
    borderRadius: 6,
    overflow: 'hidden',
  },
  cardFooter: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingInline: 2,
    marginTop: 8,
    marginBottom: 4,
  },
  cardLabel: { fontSize: 13, fontWeight: 600 },

  status: { margin: 0, minHeight: 20 },
  muted: { color: 'var(--color-muted)', fontSize: 13 },
  ok: { color: '#059669', fontSize: 13 },
};
