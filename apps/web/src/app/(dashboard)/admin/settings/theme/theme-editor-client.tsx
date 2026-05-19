'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ApiError } from '@/lib/api/client';

// Apply theme tokens as CSS custom properties on the document root.
// Called on live preview (debounced) and immediately after save.
function applyThemeToCssVars(t: ThemeValues): void {
  if (typeof document === 'undefined') return;
  const r = document.documentElement;
  r.style.setProperty('--color-primary', t.primary);
  r.style.setProperty('--color-primary-fg', t.primaryFg);
  r.style.setProperty('--color-bg', t.bg);
  r.style.setProperty('--color-fg', t.fg);
  r.style.setProperty('--color-border', t.border);
  r.style.setProperty('--color-muted', t.muted);
  r.style.setProperty('--color-danger', t.danger);
  r.style.setProperty('--radius', t.radius);
}

interface ThemeValues {
  primary: string;
  primaryFg: string;
  bg: string;
  fg: string;
  border: string;
  muted: string;
  danger: string;
  radius: string;
}

const DEFAULTS: ThemeValues = {
  primary: '#2563eb',
  primaryFg: '#ffffff',
  bg: '#ffffff',
  fg: '#0f172a',
  border: '#e2e8f0',
  muted: '#64748b',
  danger: '#ef4444',
  radius: '6px',
};

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

export function ThemeEditorClient({ officeId }: { officeId?: string }) {
  const t = useTranslations('adminPages');
  const [theme, setTheme] = useState<ThemeValues>(DEFAULTS);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load current theme from API
  useEffect(() => {
    const qs = officeId ? `?officeId=${encodeURIComponent(officeId)}` : '';
    fetch(`/api/admin/theme${qs}`, { credentials: 'include' })
      .then((r) => r.json())
      .then((d) => {
        if (d && typeof d === 'object' && d.primary) setTheme(d as ThemeValues);
      })
      .catch(() => null);
  }, [officeId]);

  // Live preview — debounced 150 ms so rapid color-picker drags don't flood
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => applyThemeToCssVars(theme), 150);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [theme]);

  // WS listener — receive theme:updated from other clients / sessions
  useEffect(() => {
    const wsUrl = process.env.NEXT_PUBLIC_WS_URL;
    if (!wsUrl) return;
    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(wsUrl);
      ws.onmessage = (e) => {
        try {
          const msg = JSON.parse(e.data as string) as { event: string; payload: unknown };
          if (msg.event === 'theme:updated') {
            const themeVal = msg.payload as ThemeValues;
            setTheme(themeVal);
            applyThemeToCssVars(themeVal);
            localStorage.setItem('ga10-theme', JSON.stringify(themeVal));
          }
        } catch { /* ignore */ }
      };
    } catch { /* ignore WS errors — theme preview still works */ }
    return () => ws?.close();
  }, []);

  function set<K extends keyof ThemeValues>(k: K, v: ThemeValues[K]) {
    setTheme((prev) => ({ ...prev, [k]: v }));
    setSaved(false);
  }

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const csrf = readCookie('zn45_csrf');
      const qs = officeId ? `?officeId=${encodeURIComponent(officeId)}` : '';
      const res = await fetch(`/api/admin/theme${qs}`, {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'content-type': 'application/json',
          ...(csrf ? { 'x-csrf-token': csrf } : {}),
        },
        body: JSON.stringify(theme),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new ApiError(res.status, body?.error?.code ?? 'http_error');
      }
      // Apply immediately for the saving user; other clients receive via WS.
      applyThemeToCssVars(theme);
      localStorage.setItem('ga10-theme', JSON.stringify(theme));
      setSaved(true);
    } catch (e) {
      setError(e instanceof ApiError ? e.code : (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function onReset() {
    setTheme(DEFAULTS);
    setSaved(false);
  }

  return (
    <form onSubmit={onSave} style={S.form}>
      <div style={S.grid}>
        <ColorField label={t('settings.theme.fields.primary')} value={theme.primary} onChange={(v) => set('primary', v)} />
        <ColorField label={t('settings.theme.fields.primaryFg')} value={theme.primaryFg} onChange={(v) => set('primaryFg', v)} />
        <ColorField label={t('settings.theme.fields.bg')} value={theme.bg} onChange={(v) => set('bg', v)} />
        <ColorField label={t('settings.theme.fields.fg')} value={theme.fg} onChange={(v) => set('fg', v)} />
        <ColorField label={t('settings.theme.fields.border')} value={theme.border} onChange={(v) => set('border', v)} />
        <ColorField label={t('settings.theme.fields.muted')} value={theme.muted} onChange={(v) => set('muted', v)} />
        <ColorField label={t('settings.theme.fields.danger')} value={theme.danger} onChange={(v) => set('danger', v)} />
        <label style={S.field}>
          <span style={S.fieldLabel}>{t('settings.theme.fields.radius')}</span>
          <input
            type="text"
            value={theme.radius}
            onChange={(e) => set('radius', e.target.value)}
            style={S.textInput}
            placeholder="6px"
          />
        </label>
      </div>

      <Preview theme={theme} previewLabel={t('settings.theme.preview')} buttonLabels={{ primary: t('settings.theme.previewButtons.primary'), secondary: t('settings.theme.previewButtons.secondary'), danger: t('settings.theme.previewButtons.danger') }} mutedLabel={t('settings.theme.previewMuted')} />

      {error && <p style={S.error}>{error}</p>}
      {saved && <p style={S.success}>{t('settings.theme.savedMessage')}</p>}

      <div style={S.actions}>
        <button type="button" onClick={onReset} style={S.resetBtn} disabled={busy}>
          {t('settings.theme.resetToDefaults')}
        </button>
        <button type="submit" style={S.saveBtn} disabled={busy}>
          {busy ? t('settings.theme.saving') : t('settings.theme.saveTheme')}
        </button>
      </div>
    </form>
  );
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label style={S.field}>
      <span style={S.fieldLabel}>{label}</span>
      <div style={S.colorRow}>
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} style={S.colorPicker} />
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          style={S.hexInput}
          maxLength={9}
        />
      </div>
    </label>
  );
}

function Preview({
  theme,
  previewLabel,
  buttonLabels,
  mutedLabel,
}: {
  theme: ThemeValues;
  previewLabel: string;
  buttonLabels: { primary: string; secondary: string; danger: string };
  mutedLabel: string;
}) {
  return (
    <div
      style={{
        background: theme.bg,
        border: `1px solid ${theme.border}`,
        borderRadius: theme.radius,
        padding: 20,
        marginTop: 16,
      }}
    >
      <p style={{ margin: '0 0 12px', fontWeight: 600, color: theme.fg, fontSize: 14 }}>{previewLabel}</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button
          type="button"
          style={{
            background: theme.primary,
            color: theme.primaryFg,
            border: 'none',
            borderRadius: theme.radius,
            padding: '8px 18px',
            fontSize: 14,
            cursor: 'default',
          }}
        >
          {buttonLabels.primary}
        </button>
        <button
          type="button"
          style={{
            background: 'transparent',
            color: theme.fg,
            border: `1px solid ${theme.border}`,
            borderRadius: theme.radius,
            padding: '8px 18px',
            fontSize: 14,
            cursor: 'default',
          }}
        >
          {buttonLabels.secondary}
        </button>
        <button
          type="button"
          style={{
            background: theme.danger,
            color: '#fff',
            border: 'none',
            borderRadius: theme.radius,
            padding: '8px 18px',
            fontSize: 14,
            cursor: 'default',
          }}
        >
          {buttonLabels.danger}
        </button>
      </div>
      <p style={{ margin: '12px 0 0', color: theme.muted, fontSize: 13 }}>{mutedLabel}</p>
    </div>
  );
}

const S: Record<string, React.CSSProperties> = {
  form: { display: 'flex', flexDirection: 'column', gap: 0, maxWidth: 640 },
  grid: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 },
  field: { display: 'flex', flexDirection: 'column', gap: 6 },
  fieldLabel: { fontSize: 13, color: '#64748b', fontWeight: 500 },
  colorRow: { display: 'flex', gap: 8, alignItems: 'center' },
  colorPicker: { width: 40, height: 36, padding: 2, border: '1px solid #e2e8f0', borderRadius: 4, cursor: 'pointer' },
  hexInput: { flex: 1, padding: '7px 10px', border: '1px solid #e2e8f0', borderRadius: 4, fontSize: 14, fontFamily: 'monospace' },
  textInput: { padding: '7px 10px', border: '1px solid #e2e8f0', borderRadius: 4, fontSize: 14 },
  actions: { display: 'flex', gap: 10, marginTop: 20, justifyContent: 'flex-end' },
  saveBtn: { background: '#2563eb', color: '#fff', border: 'none', borderRadius: 6, padding: '9px 22px', fontSize: 14, fontWeight: 500, cursor: 'pointer' },
  resetBtn: { background: 'transparent', color: '#64748b', border: '1px solid #e2e8f0', borderRadius: 6, padding: '9px 18px', fontSize: 14, cursor: 'pointer' },
  error: { color: '#ef4444', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 4, padding: '8px 10px', margin: '12px 0 0' },
  success: { color: '#15803d', fontSize: 13, background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 4, padding: '8px 10px', margin: '12px 0 0' },
};
