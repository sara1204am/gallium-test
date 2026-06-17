'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { THEMES, applyTheme, readStoredTheme } from '@/lib/theme';
import type { ThemeId, ThemeMode } from '@/lib/theme';
import { setPreference } from '@/lib/api/user';

/**
 * RailThemePanel — theme-picker popover for the redesigned sidebar "rail".
 *
 * Visual shell is ported from the design prototype's `ThemePanel`
 * (tmp/design_handoff_rail_sidebar/Gallium Rail.html). Behaviour reuses the
 * app's existing theme engine and replicates `ThemeSelector`'s side-effects
 * exactly so the whole app recolors and persistence stays in sync:
 *   - `applyTheme(id, mode)` recolors the document + persists to localStorage.
 *   - `setPreference('theme'|'mode', value)` persists server-side.
 * Selection is optimistic: apply immediately, then persist; on failure roll
 * back to the last persisted value.
 *
 * The 'custom' theme is intentionally excluded — only the 4 built-in presets
 * (default, ocean, forest, sunset) are shown.
 */

/** Keyframe name unique to this panel's entrance animation. */
const KEYFRAME = 'railThemeUpIn';

/** Built-in presets only (no 'custom'). */
const PRESETS = THEMES.filter((t) => t.id !== 'custom');

export function RailThemePanel({ onClose }: { onClose?: () => void }) {
  const t = useTranslations('navigation');

  const [selected, setSelected] = useState<{ id: ThemeId; mode: ThemeMode }>(() =>
    readStoredTheme(),
  );

  // Last-persisted values, used to roll back on a failed server persist.
  const [persisted, setPersisted] = useState<{ id: ThemeId; mode: ThemeMode }>(() =>
    readStoredTheme(),
  );

  function selectTheme(id: ThemeId) {
    if (id !== selected.id) {
      const next = { id, mode: selected.mode };
      setSelected(next);
      applyTheme(id, next.mode);
      // Best-effort server persist; `applyTheme` already wrote localStorage, so
      // the choice survives a reload regardless. The panel closes immediately
      // (below), so we don't roll back UI state here.
      void setPreference('theme', id).catch(() => undefined);
    }
    // Picking a preset is the terminal action — close the popover.
    onClose?.();
  }

  async function selectMode(mode: ThemeMode) {
    if (mode === selected.mode) return;
    const prev = persisted;
    const next = { id: selected.id, mode };
    setSelected(next);
    applyTheme(next.id, mode);
    try {
      await setPreference('mode', mode);
      setPersisted(next);
    } catch {
      setSelected(prev);
      applyTheme(prev.id, prev.mode);
    }
  }

  const modeButtons: Array<{ value: ThemeMode; emoji: string; label: string }> = [
    { value: 'light', emoji: '☀', label: t('theme.light') },
    { value: 'dark', emoji: '🌙', label: t('theme.dark') },
  ];

  return (
    <div
      role="dialog"
      aria-label={t('theme.title')}
      style={{
        width: 200,
        background: 'var(--rail-hdr)',
        borderRadius: 12,
        border: '1px solid rgba(255,255,255,0.18)',
        boxShadow: '0 14px 44px rgba(0,0,0,0.45)',
        overflow: 'hidden',
        fontFamily: 'inherit',
        animation: `${KEYFRAME} .18s cubic-bezier(0.34,1.56,0.64,1)`,
      }}
    >
      <style>{`@keyframes ${KEYFRAME}{from{opacity:0;transform:translateY(8px) scale(.97)}to{opacity:1;transform:translateY(0) scale(1)}}`}</style>

      {/* ── Header: title + light/dark segmented toggle ──────────────────── */}
      <div
        style={{
          padding: '10px 10px 8px',
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          borderBottom: '1px solid rgba(255,255,255,0.1)',
        }}
      >
        <span
          style={{
            fontSize: 10,
            fontWeight: 700,
            letterSpacing: '.09em',
            color: 'rgba(255,255,255,0.3)',
            flex: 1,
            textTransform: 'uppercase',
          }}
        >
          {t('theme.title')}
        </span>
        <div
          style={{
            display: 'flex',
            gap: 2,
            background: 'rgba(0,0,0,0.28)',
            borderRadius: 7,
            padding: 2,
          }}
        >
          {modeButtons.map(({ value, emoji, label }) => {
            const sel = selected.mode === value;
            return (
              <button
                key={value}
                type="button"
                onClick={() => void selectMode(value)}
                aria-pressed={sel}
                style={{
                  padding: '3px 9px',
                  borderRadius: 5,
                  border: 'none',
                  cursor: 'pointer',
                  background: sel ? 'rgba(255,255,255,0.15)' : 'transparent',
                  color: sel ? '#fff' : 'rgba(255,255,255,0.35)',
                  fontSize: 11,
                  fontWeight: sel ? 600 : 400,
                  fontFamily: 'inherit',
                }}
              >
                {emoji} {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* ── 2×2 preset grid ──────────────────────────────────────────────── */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 5,
          padding: 8,
        }}
      >
        {PRESETS.map((theme) => {
          const colors = theme[selected.mode];
          const primary = colors.primary;
          const sel = selected.id === theme.id;
          return (
            <button
              key={theme.id}
              type="button"
              onClick={() => void selectTheme(theme.id)}
              aria-pressed={sel}
              style={{
                background: sel ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.22)',
                border: sel
                  ? '2px solid rgba(255,255,255,0.5)'
                  : '2px solid transparent',
                borderRadius: 9,
                padding: '8px 7px 6px',
                cursor: 'pointer',
              }}
            >
              {/* Mini preview: 16px brand sidebar + content area */}
              <div style={{ display: 'flex', gap: 3, marginBottom: 4, height: 28 }}>
                <div
                  style={{
                    width: 16,
                    borderRadius: 3,
                    background: primary,
                    flexShrink: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    padding: '3px 2px',
                    gap: 2,
                  }}
                >
                  <div style={{ height: 3, borderRadius: 1, background: 'rgba(255,255,255,0.7)' }} />
                  <div style={{ height: 2, borderRadius: 1, background: 'rgba(255,255,255,0.3)' }} />
                </div>
                <div
                  style={{
                    flex: 1,
                    borderRadius: 3,
                    background: 'rgba(255,255,255,0.18)',
                    display: 'flex',
                    flexDirection: 'column',
                    padding: 3,
                    gap: 2,
                  }}
                >
                  <div style={{ width: '70%', height: 2, borderRadius: 1, background: 'rgba(255,255,255,0.25)' }} />
                  <div style={{ height: 2, borderRadius: 1, background: 'rgba(255,255,255,0.18)' }} />
                  <div style={{ width: '50%', height: 2, borderRadius: 1, background: primary, opacity: 0.7 }} />
                </div>
              </div>

              {/* Label + (selected) check badge */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 500,
                    color: 'rgba(255,255,255,0.82)',
                  }}
                >
                  {theme.label}
                </span>
                {sel && (
                  <span
                    style={{
                      width: 13,
                      height: 13,
                      borderRadius: '50%',
                      background: 'rgba(255,255,255,0.9)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: primary,
                    }}
                  >
                    <i className="pi pi-check" style={{ fontSize: 8 }} aria-hidden="true" />
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
