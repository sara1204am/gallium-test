'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { THEMES, applyTheme, readStoredTheme } from '@/lib/theme';
import type { ThemeColors, ThemeId, ThemeMode } from '@/lib/theme';
import { setPreference } from '@/lib/api/user';

/** Shape returned by /api/system/theme for runtime custom colours. */
interface SystemThemeResponse {
  defaultId: string;
  mode: string;
  customLight: ThemeColors;
  customDark: ThemeColors;
}

// ── Mini UI preview ──────────────────────────────────────────────────────────

/**
 * Renders a tiny thumbnail of the application chrome using inline styles so
 * it always shows the palette of the theme being previewed, regardless of
 * which theme is currently active in the document.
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
        borderRadius: 5,
        border: `1px solid ${c.border}`,
      }}
    >
      {/* Sidebar */}
      <div
        style={{
          width: 22,
          background: c.primary,
          flexShrink: 0,
          padding: '8px 4px',
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
        }}
      >
        {([20, 14, 14, 14] as const).map((w, i) => (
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
            height: 12,
            background: c.surface,
            borderBottom: `1px solid ${c.border}`,
            display: 'flex',
            alignItems: 'center',
            paddingInline: 5,
            gap: 4,
          }}
        >
          <div style={{ height: 3, flex: 1, background: `${c.fg}22`, borderRadius: 2 }} />
          <div
            style={{ width: 8, height: 8, borderRadius: '50%', background: `${c.primary}99`, flexShrink: 0 }}
          />
        </div>

        {/* Content */}
        <div style={{ flex: 1, padding: '5px 6px', display: 'flex', flexDirection: 'column', gap: 3 }}>
          <div style={{ height: 3, width: '78%', background: `${c.fg}28`, borderRadius: 2 }} />
          <div style={{ height: 3, width: '58%', background: `${c.fg}1e`, borderRadius: 2 }} />
          <div style={{ height: 3, width: '68%', background: `${c.fg}1e`, borderRadius: 2 }} />
          {/* Primary button */}
          <div style={{ marginTop: 4, height: 8, width: 28, background: c.primary, borderRadius: 3 }} />
        </div>
      </div>
    </div>
  );
}

// ── Checkmark badge ──────────────────────────────────────────────────────────

function CheckBadge({ color }: { color: string }) {
  return (
    <span
      style={{
        width: 14,
        height: 14,
        borderRadius: '50%',
        background: color,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
    >
      <svg width="8" height="8" viewBox="0 0 10 10" fill="none" aria-hidden="true">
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

// ── Palette icon ─────────────────────────────────────────────────────────────

function PaletteIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="13.5" cy="6.5" r="0.5" fill="currentColor" />
      <circle cx="17.5" cy="10.5" r="0.5" fill="currentColor" />
      <circle cx="8.5" cy="7.5" r="0.5" fill="currentColor" />
      <circle cx="6.5" cy="12.5" r="0.5" fill="currentColor" />
      <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z" />
    </svg>
  );
}

// ── ThemeSelector ────────────────────────────────────────────────────────────

export function ThemeSelector() {
  const [current, setCurrent] = useState<ThemeId>('default');
  const [mode, setMode] = useState<ThemeMode>('light');
  const [open, setOpen] = useState(false);
  const [customColors, setCustomColors] = useState<{ light: ThemeColors; dark: ThemeColors } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const t = useTranslations('themeSelector');

  // Optimistic persistence status + last-persisted values for rollback.
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle');
  const persistedTheme = useRef<ThemeId>('default');
  const persistedMode = useRef<ThemeMode>('light');
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (savedTimer.current) clearTimeout(savedTimer.current);
    },
    [],
  );

  // Hydrate from localStorage on mount
  useEffect(() => {
    const { id, mode: m } = readStoredTheme();
    setCurrent(id);
    setMode(m);
    persistedTheme.current = id;
    persistedMode.current = m;
  }, []);

  // Fetch runtime custom colours from server on mount
  useEffect(() => {
    fetch('/api/system/theme', { cache: 'no-store' })
      .then((r) => r.ok ? r.json() as Promise<SystemThemeResponse> : null)
      .then((d) => {
        if (!d) return;
        const colors = { light: d.customLight, dark: d.customDark };
        setCustomColors(colors);
        try {
          localStorage.setItem('ga10-theme-custom', JSON.stringify(colors));
        } catch { /* storage may be unavailable */ }
      })
      .catch(() => null);
  }, []);

  // Close on click-outside
  useEffect(() => {
    if (!open) return;
    function onOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  function applyFor(id: ThemeId, m: ThemeMode) {
    if (id === 'custom') applyTheme(id, m, customColors ?? undefined);
    else applyTheme(id, m);
  }

  function flashSaved() {
    setStatus('saved');
    if (savedTimer.current) clearTimeout(savedTimer.current);
    savedTimer.current = setTimeout(() => setStatus('idle'), 4000);
  }

  // Optimistic: apply immediately, persist server-side, roll back to the last
  // persisted value on failure.
  async function selectTheme(id: ThemeId) {
    const prev = persistedTheme.current;
    setCurrent(id);
    applyFor(id, mode);
    setStatus('saving');
    try {
      await setPreference('theme', id);
      persistedTheme.current = id;
      flashSaved();
    } catch {
      setCurrent(prev);
      applyFor(prev, mode);
      setStatus('failed');
    }
  }

  async function handleMode(newMode: ThemeMode) {
    if (newMode === mode) return;
    const prev = persistedMode.current;
    setMode(newMode);
    applyFor(current, newMode);
    setStatus('saving');
    try {
      await setPreference('mode', newMode);
      persistedMode.current = newMode;
      flashSaved();
    } catch {
      setMode(prev);
      applyFor(current, prev);
      setStatus('failed');
    }
  }

  async function retryPersist() {
    setStatus('saving');
    try {
      await Promise.all([setPreference('theme', current), setPreference('mode', mode)]);
      persistedTheme.current = current;
      persistedMode.current = mode;
      flashSaved();
    } catch {
      setStatus('failed');
    }
  }

  // Resolve the active primary colour — for custom use runtime colours if available.
  const activeTheme = THEMES.find((t) => t.id === current) ?? THEMES[0];
  const activePrimary = current === 'custom' && customColors
    ? (mode === 'dark' ? customColors.dark.primary : customColors.light.primary)
    : activeTheme[mode].primary;

  return (
    <div ref={containerRef} style={{ position: 'relative' }}>
      {/* ── Trigger button ─────────────────────────────────────────────────── */}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={t('change')}
        aria-haspopup="true"
        aria-expanded={open}
        title={t('change')}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          padding: '6px 8px',
          border: 'none',
          borderRadius: 6,
          background: open ? 'var(--color-muted-bg)' : 'transparent',
          color: 'var(--color-muted)',
          cursor: 'pointer',
          transition: 'background 0.15s, color 0.15s',
        }}
      >
        <PaletteIcon />
        {/* Active colour dot */}
        <span
          style={{
            width: 8,
            height: 8,
            borderRadius: '50%',
            background: activePrimary,
            flexShrink: 0,
            boxShadow: `0 0 0 1px ${activePrimary}55`,
          }}
        />
      </button>

      {/* ── Popover panel ──────────────────────────────────────────────────── */}
      {open && (
        <div
          role="dialog"
          aria-label={t('selectorLabel')}
          style={{
            position: 'absolute',
            right: 0,
            top: 'calc(100% + 8px)',
            zIndex: 50,
            width: 284,
            padding: 12,
            borderRadius: 12,
            background: 'var(--color-surface-raised)',
            border: '1px solid var(--color-border)',
            boxShadow: '0 8px 32px rgba(0,0,0,0.15)',
          }}
        >
          {/* Header row */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 10,
            }}
          >
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '0.06em',
                color: 'var(--color-muted)',
                textTransform: 'uppercase',
              }}
            >
              {t('heading')}
            </span>

            {/* Light / Dark pill toggle */}
            <div
              style={{
                display: 'flex',
                background: 'var(--color-muted-bg)',
                borderRadius: 7,
                padding: 2,
                gap: 2,
              }}
            >
              {(['light', 'dark'] as ThemeMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => handleMode(m)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: '3px 10px',
                    borderRadius: 5,
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: 12,
                    fontWeight: 500,
                    background: mode === m ? 'var(--color-bg)' : 'transparent',
                    color: mode === m ? 'var(--color-fg)' : 'var(--color-muted)',
                    boxShadow: mode === m ? '0 1px 3px rgba(0,0,0,0.12)' : 'none',
                    transition: 'all 0.15s',
                  }}
                  aria-pressed={mode === m}
                >
                  {m === 'light' ? '☀️' : '🌙'} {m === 'light' ? t('light') : t('dark')}
                </button>
              ))}
            </div>
          </div>

          {/* Persistence status (optimistic save / saved / failed + retry) */}
          {status !== 'idle' && (
            <div
              aria-live="polite"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                marginBottom: 8,
                fontSize: 11,
                color: status === 'failed' ? 'var(--color-danger)' : 'var(--color-muted)',
              }}
            >
              {status === 'saving' && <span>{t('persistSaving')}</span>}
              {status === 'saved' && (
                <span>
                  ✓ {t('persistSaved')}
                </span>
              )}
              {status === 'failed' && (
                <>
                  <span>{t('persistFailed')}</span>
                  <button
                    type="button"
                    onClick={retryPersist}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--color-primary)',
                      cursor: 'pointer',
                      fontSize: 11,
                      fontWeight: 600,
                      padding: 0,
                    }}
                  >
                    {t('retry')}
                  </button>
                </>
              )}
            </div>
          )}

          {/* 2 × 2 theme cards */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            {THEMES.map((theme) => {
              const colors = theme.id === 'custom' && customColors
                ? customColors[mode]
                : theme[mode];
              const isActive = current === theme.id;
              return (
                <button
                  key={theme.id}
                  type="button"
                  onClick={() => selectTheme(theme.id)}
                  aria-pressed={isActive}
                  aria-label={t('themeOptionLabel', { name: theme.label })}
                  style={{
                    border: `2px solid ${isActive ? colors.primary : 'var(--color-border)'}`,
                    borderRadius: 8,
                    padding: 3,
                    background: 'transparent',
                    cursor: 'pointer',
                    transition: 'border-color 0.15s, box-shadow 0.15s',
                    boxShadow: isActive ? `0 0 0 3px ${colors.primary}33` : 'none',
                    outline: 'none',
                  }}
                >
                  {/* Mini preview */}
                  <div style={{ height: 62, borderRadius: 5, overflow: 'hidden' }}>
                    <MiniPreview c={colors} />
                  </div>

                  {/* Label row */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      paddingInline: 2,
                      marginTop: 5,
                    }}
                  >
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        color: 'var(--color-fg)',
                      }}
                    >
                      {theme.label}
                    </span>
                    {isActive && <CheckBadge color={colors.primary} />}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
