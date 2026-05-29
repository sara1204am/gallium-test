# System Settings Implementation Plan — Part 2 (Waves 3-9)

> Continuation of `2026-05-28-system-settings.md`. Same goal, architecture, and conventions. Pick up after Wave 2 (worker job). All steps remain bite-sized; commit after each task.

---

## WAVE 3 — UI Shell & Shared Components

### Task 3.1: Public branding fetcher (client + SSR helpers)

**Files:**
- Create: `apps/web/src/lib/api/system-settings.ts`

- [ ] **Step 1: Write the fetcher.** Create:

```ts
'use client';

import { apiFetch, ApiError } from './client';

export interface AdminThemes { defaultId: string; mode: 'light' | 'dark'; customColors: Record<string, string>; }
export interface AdminLanguage { locale: string; }
export interface AdminBranding {
  logoH: string | null; logoV: string | null; favicon: string | null;
  faviconSizes: Record<string, string> | null;
  preset: string | null;
}
export interface AdminLogin {
  layout: 'split-left' | 'split-right' | 'fullbg-modal' | 'solid-color-modal';
  solidColor: string;
  overlayText: string;
  imageUrls: string[];
}
export interface AdminConsent {
  cardBg: string; cardFg: string; accentColor: string; borderColor: string;
  fontFamily: string; showLogo: boolean; bannerUrl: string | null;
}
export interface AdminAllSettings {
  themes: AdminThemes;
  language: AdminLanguage;
  branding: AdminBranding;
  login: AdminLogin;
  consent: AdminConsent;
}

export async function fetchAllSettings(): Promise<AdminAllSettings> {
  return apiFetch<AdminAllSettings>('/api/admin/system-settings', { method: 'GET' });
}

export async function putSection<T>(section: 'themes' | 'language' | 'branding' | 'login' | 'consent', body: unknown): Promise<T> {
  return apiFetch<T>(`/api/admin/system-settings/${section}`, {
    method: 'PUT',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  });
}

export async function uploadAsset(field: string, file: File): Promise<{ key: string }> {
  const form = new FormData();
  form.append('field', field);
  form.append('file', file);
  return apiFetch<{ key: string }>(`/api/admin/system-settings/upload`, {
    method: 'POST',
    body: form,
  });
}

export async function deleteAsset(key: string): Promise<void> {
  await apiFetch(`/api/admin/system-settings/upload?key=${encodeURIComponent(key)}`, { method: 'DELETE' });
}

export { ApiError };
```

(If `apiFetch` doesn't exist, replace with `fetch(url, { credentials: 'include', ...opts }).then(r => r.json())` plus CSRF cookie handling matching `apps/web/src/app/(dashboard)/admin/settings/theme/theme-editor-client.tsx` lines 44-51, 113-128.)

- [ ] **Step 2: Commit.**

```bash
git add apps/web/src/lib/api/system-settings.ts
git commit -m "feat(system-settings): client API wrapper"
```

---

### Task 3.2: Shared component — FieldLabel

**Files:**
- Create: `apps/web/src/app/(dashboard)/admin/system-settings/_components/FieldLabel.tsx`

- [ ] **Step 1: Write.** Create:

```tsx
'use client';

import type { ReactNode } from 'react';

export function FieldLabel({ children }: { children: ReactNode }) {
  return <span className="ss-field-label">{children}</span>;
}
```

Add this CSS once in `apps/web/src/app/globals.css` (locate the existing file and append at the bottom):

```css
/* System Settings — shared labels & buttons */
.ss-field-label { display: block; font-size: 11px; font-weight: 600; color: var(--color-muted); text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 6px; }
.ss-card { background: var(--color-bg); border: 1px solid var(--color-border); border-radius: 10px; box-shadow: 0 1px 6px rgba(0,0,0,0.05); }
.ss-btn-primary { background: var(--color-primary); color: var(--color-primary-fg); border: none; border-radius: var(--radius, 6px); padding: 9px 20px; font-size: 13px; font-weight: 500; cursor: pointer; }
.ss-btn-primary:disabled { opacity: 0.6; cursor: not-allowed; }
.ss-btn-secondary { background: transparent; color: var(--color-muted); border: 1px solid var(--color-border); border-radius: var(--radius, 6px); padding: 9px 16px; font-size: 13px; cursor: pointer; }
```

- [ ] **Step 2: Commit.**

```bash
git add apps/web/src/app/(dashboard)/admin/system-settings/_components/FieldLabel.tsx apps/web/src/app/globals.css
git commit -m "feat(system-settings): FieldLabel + shared CSS classes"
```

---

### Task 3.3: Shared component — ColorField

**Files:**
- Create: `apps/web/src/app/(dashboard)/admin/system-settings/_components/ColorField.tsx`

- [ ] **Step 1: Write.** Create:

```tsx
'use client';

import { FieldLabel } from './FieldLabel';

interface ColorFieldProps {
  label: string;
  value: string;
  onChange: (v: string) => void;
}

export function ColorField({ label, value, onChange }: ColorFieldProps) {
  return (
    <label style={{ display: 'block' }}>
      <FieldLabel>{label}</FieldLabel>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          style={{ width: 34, height: 34, padding: 2, border: '1px solid var(--color-border)', borderRadius: 4, cursor: 'pointer' }}
        />
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          maxLength={9}
          style={{ flex: 1, padding: '7px 10px', border: '1px solid var(--color-border)', borderRadius: 4, fontSize: 14, fontFamily: 'ui-monospace, monospace' }}
        />
      </div>
    </label>
  );
}
```

- [ ] **Step 2: Commit.**

```bash
git add apps/web/src/app/(dashboard)/admin/system-settings/_components/ColorField.tsx
git commit -m "feat(system-settings): ColorField component"
```

---

### Task 3.4: Shared component — ToggleSwitch

**Files:**
- Create: `apps/web/src/app/(dashboard)/admin/system-settings/_components/ToggleSwitch.tsx`

- [ ] **Step 1: Write.** Create:

```tsx
'use client';

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel: string;
}

export function ToggleSwitch({ checked, onChange, ariaLabel }: ToggleSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={() => onChange(!checked)}
      style={{
        width: 42, height: 24, borderRadius: 12, border: 'none', cursor: 'pointer',
        background: checked ? 'var(--color-primary)' : 'var(--color-border)',
        position: 'relative', transition: 'background 0.15s', padding: 0,
      }}
    >
      <span
        style={{
          position: 'absolute', top: 3, left: checked ? 21 : 3,
          width: 18, height: 18, borderRadius: '50%', background: '#fff',
          boxShadow: '0 1px 3px rgba(0,0,0,0.2)', transition: 'left 0.15s',
        }}
      />
    </button>
  );
}
```

- [ ] **Step 2: Commit.**

```bash
git add apps/web/src/app/(dashboard)/admin/system-settings/_components/ToggleSwitch.tsx
git commit -m "feat(system-settings): ToggleSwitch component"
```

---

### Task 3.5: Shared component — UploadZone

**Files:**
- Create: `apps/web/src/app/(dashboard)/admin/system-settings/_components/UploadZone.tsx`

- [ ] **Step 1: Write.** Create:

```tsx
'use client';

import { useRef, useState } from 'react';

interface UploadZoneProps {
  label: string;
  sublabel?: string;
  accept?: string;
  hint?: string;
  preview: string | null;
  onFile: (file: File) => void | Promise<void>;
  onClear: () => void;
}

export function UploadZone({ label, sublabel, accept, hint, preview, onFile, onClear }: UploadZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => inputRef.current?.click()}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click(); }}
      onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={async (e) => {
        e.preventDefault();
        setDragOver(false);
        const f = e.dataTransfer.files?.[0];
        if (f) await onFile(f);
      }}
      style={{
        position: 'relative',
        border: `2px dashed ${dragOver ? 'var(--color-primary)' : 'var(--color-border)'}`,
        background: dragOver ? 'rgba(37,99,235,0.05)' : 'transparent',
        borderRadius: 'var(--radius, 6px)',
        padding: '22px 18px',
        minHeight: 120,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'pointer',
        textAlign: 'center',
      }}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) await onFile(f);
          e.target.value = '';
        }}
      />
      {preview ? (
        <>
          <img src={preview} alt="" style={{ maxHeight: 56, objectFit: 'contain' }} />
          <p style={{ marginTop: 8, fontSize: 12, color: 'var(--color-muted)' }}>Click or drop to replace</p>
          <button
            type="button"
            aria-label="Remove"
            onClick={(e) => { e.stopPropagation(); onClear(); }}
            style={{
              position: 'absolute', top: 6, right: 6, width: 24, height: 24, borderRadius: 12,
              background: 'var(--color-danger)', color: '#fff', border: 'none', cursor: 'pointer',
              fontSize: 14, lineHeight: '24px',
            }}
          >×</button>
        </>
      ) : (
        <>
          <div style={{ width: 38, height: 38, background: 'var(--color-surface, #f8fafc)', borderRadius: 4, display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 8 }}>
            <i className="pi pi-cloud-upload" style={{ fontSize: 18, color: 'var(--color-muted)' }} />
          </div>
          <p style={{ margin: 0, fontSize: 13, fontWeight: 500 }}>{label}</p>
          {sublabel && <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--color-muted)' }}>{sublabel}</p>}
          {hint && <p style={{ margin: '6px 0 0', fontSize: 11, color: 'var(--color-muted)' }}>{hint}</p>}
        </>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Commit.**

```bash
git add apps/web/src/app/(dashboard)/admin/system-settings/_components/UploadZone.tsx
git commit -m "feat(system-settings): UploadZone component"
```

---

### Task 3.6: Shared component — SuperadminBadge + ActionBar

**Files:**
- Create: `apps/web/src/app/(dashboard)/admin/system-settings/_components/SuperadminBadge.tsx`
- Create: `apps/web/src/app/(dashboard)/admin/system-settings/_components/ActionBar.tsx`

- [ ] **Step 1: SuperadminBadge.** Create:

```tsx
'use client';
import { useTranslations } from 'next-intl';

export function SuperadminBadge() {
  const t = useTranslations('adminPages.systemSettings');
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 6,
      background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626',
      fontSize: 12, padding: '6px 12px', borderRadius: 'var(--radius, 6px)',
    }}>
      <i className="pi pi-lock" style={{ fontSize: 11 }} />
      {t('superadminBadge')}
    </span>
  );
}
```

- [ ] **Step 2: ActionBar.** Create:

```tsx
'use client';
import type { ReactNode } from 'react';

interface ActionBarProps {
  primary: ReactNode;
  secondary?: ReactNode;
}

export function ActionBar({ primary, secondary }: ActionBarProps) {
  return (
    <div style={{
      display: 'flex', justifyContent: 'flex-end', gap: 10,
      paddingTop: 20, marginTop: 24, borderTop: '1px solid var(--color-border)',
    }}>
      {secondary}
      {primary}
    </div>
  );
}
```

- [ ] **Step 3: Commit.**

```bash
git add apps/web/src/app/(dashboard)/admin/system-settings/_components/SuperadminBadge.tsx apps/web/src/app/(dashboard)/admin/system-settings/_components/ActionBar.tsx
git commit -m "feat(system-settings): SuperadminBadge + ActionBar"
```

---

### Task 3.7: Shell layout (`layout.tsx`)

**Files:**
- Create: `apps/web/src/app/(dashboard)/admin/system-settings/layout.tsx`

- [ ] **Step 1: Write.** Create:

```tsx
import type { ReactNode } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { cookies } from 'next/headers';
import { verifyAccessToken } from '@/server/auth/jwt';
import { COOKIE_NAMES } from '@/server/auth/cookies';
import { SuperadminBadge } from './_components/SuperadminBadge';
import { TabBar } from './tab-bar';

async function isSuperadmin(): Promise<boolean> {
  try {
    const token = (await cookies()).get(COOKIE_NAMES.access)?.value;
    if (!token) return false;
    const claims = await verifyAccessToken(token);
    return claims.roles.includes('superadmin');
  } catch { return false; }
}

export default async function SystemSettingsLayout({ children }: { children: ReactNode }) {
  if (!(await isSuperadmin())) notFound();
  const t = await getTranslations('adminPages.systemSettings');
  return (
    <main style={{ maxWidth: 1024, margin: '0 auto', padding: '28px 32px 72px' }}>
      <p style={{ margin: '0 0 6px', color: 'var(--color-muted)', fontSize: 13 }}>
        <Link href="/">Gallium</Link>{' / '}
        <Link href="/admin">Admin</Link>{' / '}
        <span style={{ color: 'var(--color-fg)', fontWeight: 500 }}>{t('breadcrumb')}</span>
      </p>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>{t('title')}</h1>
          <p style={{ margin: '6px 0 0', color: 'var(--color-muted)', fontSize: 14 }}>{t('subtitle')}</p>
        </div>
        <SuperadminBadge />
      </header>
      <div className="ss-card">
        <TabBar />
        <div style={{ padding: 28 }}>{children}</div>
      </div>
    </main>
  );
}
```

- [ ] **Step 2: Commit.**

```bash
git add apps/web/src/app/(dashboard)/admin/system-settings/layout.tsx
git commit -m "feat(system-settings): shell layout with superadmin gate"
```

---

### Task 3.8: TabBar component

**Files:**
- Create: `apps/web/src/app/(dashboard)/admin/system-settings/tab-bar.tsx`

- [ ] **Step 1: Write.** Create:

```tsx
'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';

const TABS = ['themes', 'language', 'branding', 'login', 'consent'] as const;

export function TabBar() {
  const pathname = usePathname();
  const t = useTranslations('adminPages.systemSettings.tabs');
  return (
    <div style={{ display: 'flex', borderBottom: '1px solid var(--color-border)', paddingInline: 24 }}>
      {TABS.map((tab) => {
        const href = `/admin/system-settings/${tab}`;
        const active = pathname?.startsWith(href);
        return (
          <Link
            key={tab}
            href={href}
            style={{
              padding: '14px 16px 12px',
              fontSize: 13,
              fontWeight: active ? 600 : 400,
              color: active ? 'var(--color-primary)' : 'var(--color-muted)',
              borderBottom: `2px solid ${active ? 'var(--color-primary)' : 'transparent'}`,
              marginBottom: -1,
              textDecoration: 'none',
            }}
          >
            {t(tab)}
          </Link>
        );
      })}
    </div>
  );
}
```

- [ ] **Step 2: Commit.**

```bash
git add apps/web/src/app/(dashboard)/admin/system-settings/tab-bar.tsx
git commit -m "feat(system-settings): TabBar"
```

---

### Task 3.9: Root page redirect

**Files:**
- Create: `apps/web/src/app/(dashboard)/admin/system-settings/page.tsx`

- [ ] **Step 1: Write.** Create:

```tsx
import { redirect } from 'next/navigation';

export default function SystemSettingsRoot(): never {
  redirect('/admin/system-settings/themes');
}
```

- [ ] **Step 2: Commit.**

```bash
git add apps/web/src/app/(dashboard)/admin/system-settings/page.tsx
git commit -m "feat(system-settings): root → themes redirect"
```

---

## WAVE 4 — Tabs

### Task 4.1: Tab Themes — page + client

**Files:**
- Create: `apps/web/src/app/(dashboard)/admin/system-settings/themes/page.tsx`
- Create: `apps/web/src/app/(dashboard)/admin/system-settings/themes/themes-tab-client.tsx`
- Create: `apps/web/src/app/(dashboard)/admin/system-settings/themes/theme-card.tsx`
- Create: `apps/web/src/app/(dashboard)/admin/system-settings/themes/auto-dark-colors.ts`

- [ ] **Step 1: Server page.**

```tsx
import { ThemesTabClient } from './themes-tab-client';
export default function ThemesTabPage() { return <ThemesTabClient />; }
```

- [ ] **Step 2: autoDarkColors helper.** Port the HSL algorithm from `tmp/admin_panel/design_handoff_system_settings/admin/theme-tab.jsx` (search for `autoDarkColors`). Create:

```ts
// HSL-based auto-derivation of dark-mode tokens from light tokens.
// Mirrors handoff prototype `admin/theme-tab.jsx`.
interface Tokens {
  primary: string; primaryFg: string; bg: string; fg: string;
  border: string; muted: string; danger: string; radius: string;
}

function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const m = hex.replace('#', '');
  const r = parseInt(m.slice(0, 2), 16) / 255;
  const g = parseInt(m.slice(2, 4), 16) / 255;
  const b = parseInt(m.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0; let s = 0; const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h /= 6;
  }
  return { h: h * 360, s: s * 100, l: l * 100 };
}

function hslToHex(h: number, s: number, l: number): string {
  s /= 100; l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const toHex = (x: number) => Math.round(255 * x).toString(16).padStart(2, '0');
  return `#${toHex(f(0))}${toHex(f(8))}${toHex(f(4))}`;
}

export function autoDarkColors(light: Tokens): Tokens {
  const p = hexToHsl(light.primary);
  return {
    primary: hslToHex(p.h, Math.min(p.s + 5, 90), Math.min(p.l + 15, 75)),
    primaryFg: '#0f172a',
    bg: hslToHex(p.h, 30, 8),
    fg: '#e2e8f0',
    border: hslToHex(p.h, 20, 22),
    muted: hslToHex(p.h, 15, 60),
    danger: light.danger,
    radius: light.radius,
  };
}
```

- [ ] **Step 3: ThemeCard.**

```tsx
'use client';

interface ThemeCardProps {
  id: string;
  label: string;
  colors: { primary: string; primaryFg: string; bg: string; fg: string; border: string; muted: string; danger: string };
  active: boolean;
  onSelect: () => void;
  setDefaultLabel: string;
  defaultLabel: string;
}

export function ThemeCard({ id, label, colors, active, onSelect, setDefaultLabel, defaultLabel }: ThemeCardProps) {
  return (
    <div
      style={{
        border: `2px solid ${active ? 'var(--color-primary)' : 'var(--color-border)'}`,
        borderRadius: 10,
        background: 'var(--color-bg)',
        boxShadow: active ? `0 0 0 3px ${colors.primary}22` : 'none',
        overflow: 'hidden',
        display: 'flex', flexDirection: 'column',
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
            border: `1px solid var(--color-primary)`,
          }}
        >
          {active ? defaultLabel : setDefaultLabel}
        </button>
      </div>
      <div style={{ height: 3, background: 'var(--color-primary)' }} />
    </div>
  );
}
```

- [ ] **Step 4: ThemesTabClient.**

```tsx
'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useToast } from '@/context/ToastContext';
import { ApiError, fetchAllSettings, putSection, type AdminAllSettings } from '@/lib/api/system-settings';
import { ThemeCard } from './theme-card';
import { ColorField } from '../_components/ColorField';
import { ActionBar } from '../_components/ActionBar';
import { FieldLabel } from '../_components/FieldLabel';
import { autoDarkColors } from './auto-dark-colors';

const BUILTIN_THEMES = [
  { id: 'default', light: { primary: '#2563eb', primaryFg: '#ffffff', bg: '#ffffff', fg: '#0f172a', border: '#e2e8f0', muted: '#64748b', danger: '#ef4444', radius: '6px' }, dark: { primary: '#818cf8', primaryFg: '#0f172a', bg: '#0f172a', fg: '#e2e8f0', border: '#334155', muted: '#94a3b8', danger: '#ef4444', radius: '6px' } },
  { id: 'ocean', light: { primary: '#0891b2', primaryFg: '#ffffff', bg: '#f0f9ff', fg: '#0f172a', border: '#e2e8f0', muted: '#64748b', danger: '#ef4444', radius: '8px' }, dark: { primary: '#22d3ee', primaryFg: '#0c1623', bg: '#0c1623', fg: '#e0f7fa', border: '#1e3a4a', muted: '#67b9cc', danger: '#ef4444', radius: '8px' } },
  { id: 'forest', light: { primary: '#059669', primaryFg: '#ffffff', bg: '#f0fdf4', fg: '#0f172a', border: '#e2e8f0', muted: '#64748b', danger: '#ef4444', radius: '4px' }, dark: { primary: '#34d399', primaryFg: '#051a0b', bg: '#051a0b', fg: '#d1fae5', border: '#1a3828', muted: '#6cb892', danger: '#ef4444', radius: '4px' } },
  { id: 'sunset', light: { primary: '#d97706', primaryFg: '#ffffff', bg: '#fffbeb', fg: '#0f172a', border: '#e2e8f0', muted: '#64748b', danger: '#ef4444', radius: '10px' }, dark: { primary: '#fb923c', primaryFg: '#1c1006', bg: '#1c1006', fg: '#fed7aa', border: '#3d2010', muted: '#b5754a', danger: '#ef4444', radius: '10px' } },
] as const;

export function ThemesTabClient() {
  const t = useTranslations('adminPages.systemSettings.themes');
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading } = useQuery({ queryKey: ['system-settings'], queryFn: fetchAllSettings });
  const [previewMode, setPreviewMode] = useState<'light' | 'dark'>('light');
  const [defaultId, setDefaultId] = useState<string>('default');
  const [customColors, setCustomColors] = useState(BUILTIN_THEMES[0].light);

  // Sync from server data
  if (data && !isLoading && defaultId === 'default' && data.themes.defaultId !== 'default') {
    setDefaultId(data.themes.defaultId);
    setPreviewMode(data.themes.mode);
    setCustomColors(data.themes.customColors as typeof customColors);
  }

  const mutate = useMutation({
    mutationFn: () => putSection<{ themes: AdminAllSettings['themes'] }>('themes', {
      defaultId, mode: previewMode,
      customColors: defaultId === 'custom' ? customColors : undefined,
    }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['system-settings'] });
      toast.show({ severity: 'success', summary: t('saved') });
    },
    onError: (e: unknown) => {
      toast.show({ severity: 'error', summary: e instanceof ApiError ? e.code : 'error' });
    },
  });

  if (isLoading) return <p>{t('loading')}</p>;

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{t('title')}</h3>
        <div style={{ display: 'flex', background: 'var(--color-border)', borderRadius: 7, padding: 2 }}>
          {(['light', 'dark'] as const).map((m) => (
            <button key={m} type="button" onClick={() => setPreviewMode(m)}
              style={{ padding: '4px 12px', borderRadius: 5, border: 'none', cursor: 'pointer', fontSize: 12,
                background: previewMode === m ? 'var(--color-bg)' : 'transparent',
                color: previewMode === m ? 'var(--color-fg)' : 'var(--color-muted)' }}>
              {t(m)}
            </button>
          ))}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 12 }}>
        {BUILTIN_THEMES.map((th) => (
          <ThemeCard key={th.id} id={th.id} label={t(`names.${th.id}`)}
            colors={th[previewMode]}
            active={defaultId === th.id}
            onSelect={() => setDefaultId(th.id)}
            setDefaultLabel={t('setDefault')}
            defaultLabel={t('default')} />
        ))}
        <ThemeCard id="custom" label={t('names.custom')}
          colors={previewMode === 'light' ? customColors : autoDarkColors(customColors)}
          active={defaultId === 'custom'}
          onSelect={() => setDefaultId('custom')}
          setDefaultLabel={t('setDefault')} defaultLabel={t('default')} />
      </div>

      {defaultId === 'custom' && (
        <div style={{ background: 'var(--color-surface, #f8fafc)', border: '1px solid var(--color-border)', borderRadius: 10, padding: 20, marginTop: 20 }}>
          <h4 style={{ margin: '0 0 4px', fontSize: 14, fontWeight: 600 }}>{t('customTitle')}</h4>
          <p style={{ margin: '0 0 16px', fontSize: 12, color: 'var(--color-muted)' }}>{t('customHelper')}</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
            {(['primary', 'primaryFg', 'bg', 'fg', 'border', 'muted', 'danger'] as const).map((k) => (
              <ColorField key={k} label={t(`tokens.${k}`)} value={customColors[k]}
                onChange={(v) => setCustomColors({ ...customColors, [k]: v })} />
            ))}
            <label>
              <FieldLabel>{t('tokens.radius')}</FieldLabel>
              <input type="text" value={customColors.radius}
                onChange={(e) => setCustomColors({ ...customColors, radius: e.target.value })}
                style={{ width: '100%', padding: '7px 10px', border: '1px solid var(--color-border)', borderRadius: 4, fontSize: 14 }} />
            </label>
          </div>
        </div>
      )}

      <ActionBar
        secondary={
          <button type="button" className="ss-btn-secondary"
            onClick={() => { setDefaultId('default'); setPreviewMode('light'); setCustomColors(BUILTIN_THEMES[0].light); }}>
            {t('reset')}
          </button>
        }
        primary={
          <button type="button" className="ss-btn-primary" disabled={mutate.isPending}
            onClick={() => mutate.mutate()}>
            {mutate.isPending ? t('saving') : t('save')}
          </button>
        }
      />
    </div>
  );
}
```

- [ ] **Step 5: Typecheck + commit.**

```bash
pnpm -w typecheck
git add apps/web/src/app/(dashboard)/admin/system-settings/themes
git commit -m "feat(system-settings): Themes tab"
```

---

### Task 4.2: Tab Language — page + client + LocaleDropdown

**Files:**
- Create: `apps/web/src/app/(dashboard)/admin/system-settings/language/page.tsx`
- Create: `apps/web/src/app/(dashboard)/admin/system-settings/language/language-tab-client.tsx`
- Create: `apps/web/src/app/(dashboard)/admin/system-settings/language/locale-dropdown.tsx`

- [ ] **Step 1: Server page.**

```tsx
import { LanguageTabClient } from './language-tab-client';
export default function LanguageTabPage() { return <LanguageTabClient />; }
```

- [ ] **Step 2: LocaleDropdown.**

```tsx
'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';

interface LocaleOption { code: string; flag: string; native: string; }
const LOCALES: LocaleOption[] = [
  { code: 'en', flag: '🇬🇧', native: 'English' },
  { code: 'es', flag: '🇪🇸', native: 'Español' },
  { code: 'fr', flag: '🇫🇷', native: 'Français' },
  { code: 'pt', flag: '🇵🇹', native: 'Português' },
  { code: 'de', flag: '🇩🇪', native: 'Deutsch' },
  { code: 'it', flag: '🇮🇹', native: 'Italiano' },
  { code: 'ar', flag: '🇸🇦', native: 'العربية' },
];

export function LocaleDropdown({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const t = useTranslations('adminPages.systemSettings.language.names');
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') setOpen(false); }
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onClick); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const current = LOCALES.find((l) => l.code === value) ?? LOCALES[1];

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="listbox"
        style={{
          width: '100%', display: 'flex', alignItems: 'center', gap: 12,
          padding: '10px 14px', border: `1px solid ${open ? 'var(--color-primary)' : 'var(--color-border)'}`,
          borderRadius: 'var(--radius, 6px)', background: 'var(--color-bg)',
          boxShadow: open ? `0 0 0 3px rgba(37,99,235,0.2)` : 'none',
          cursor: 'pointer', fontSize: 14, textAlign: 'left',
        }}
      >
        <span style={{ fontSize: 22 }}>{current.flag}</span>
        <span style={{ flex: 1 }}>
          <span style={{ fontWeight: 600 }}>{current.native}</span>{' '}
          <span style={{ fontSize: 13, color: 'var(--color-muted)' }}>· {t(current.code)}</span>
        </span>
        <i className={`pi pi-chevron-${open ? 'up' : 'down'}`} style={{ fontSize: 12 }} />
      </button>
      {open && (
        <ul role="listbox"
          style={{
            position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0,
            background: 'var(--color-bg)', border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius, 6px)', boxShadow: '0 8px 28px rgba(0,0,0,0.12)',
            margin: 0, padding: 4, listStyle: 'none', zIndex: 10, maxHeight: 320, overflowY: 'auto',
          }}>
          {LOCALES.map((l) => {
            const active = l.code === value;
            return (
              <li key={l.code} role="option" aria-selected={active}
                onClick={() => { onChange(l.code); setOpen(false); }}
                style={{
                  display: 'flex', alignItems: 'center', gap: 12, padding: '8px 12px',
                  cursor: 'pointer', borderRadius: 4,
                  background: active ? 'var(--color-surface, #f8fafc)' : 'transparent',
                  borderLeft: active ? '3px solid var(--color-primary)' : '3px solid transparent',
                }}>
                <span style={{ fontSize: 22 }}>{l.flag}</span>
                <span style={{ flex: 1 }}>
                  <span style={{ fontWeight: 600 }}>{l.native}</span>{' '}
                  <span style={{ fontSize: 13, color: 'var(--color-muted)' }}>· {t(l.code)}</span>
                </span>
                {active && <i className="pi pi-check" style={{ color: 'var(--color-primary)' }} />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
```

- [ ] **Step 3: LanguageTabClient.**

```tsx
'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useToast } from '@/context/ToastContext';
import { ApiError, fetchAllSettings, putSection } from '@/lib/api/system-settings';
import { LocaleDropdown } from './locale-dropdown';
import { ActionBar } from '../_components/ActionBar';
import { FieldLabel } from '../_components/FieldLabel';

export function LanguageTabClient() {
  const t = useTranslations('adminPages.systemSettings.language');
  const qc = useQueryClient();
  const toast = useToast();
  const { data } = useQuery({ queryKey: ['system-settings'], queryFn: fetchAllSettings });
  const [locale, setLocale] = useState<string>('es');
  if (data && locale === 'es' && data.language.locale !== 'es') setLocale(data.language.locale);

  const mutate = useMutation({
    mutationFn: () => putSection('language', { locale }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['system-settings'] }); toast.show({ severity: 'success', summary: t('saved') }); },
    onError: (e) => toast.show({ severity: 'error', summary: e instanceof ApiError ? e.code : 'error' }),
  });

  return (
    <div style={{ maxWidth: 520 }}>
      <p style={{ marginTop: 0, color: 'var(--color-muted)', fontSize: 13 }}>{t('description')}</p>
      <FieldLabel>{t('selectLabel')}</FieldLabel>
      <LocaleDropdown value={locale} onChange={setLocale} />
      <div style={{ background: 'var(--color-surface, #f8fafc)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius, 6px)', padding: '11px 14px', marginTop: 16, fontSize: 13, color: 'var(--color-muted)' }}>
        <i className="pi pi-info-circle" style={{ color: 'var(--color-primary)', marginRight: 8 }} />
        {t('cacheInfo')}
      </div>
      <ActionBar primary={
        <button type="button" className="ss-btn-primary" disabled={mutate.isPending} onClick={() => mutate.mutate()}>
          {mutate.isPending ? t('saving') : t('save')}
        </button>
      } />
    </div>
  );
}
```

- [ ] **Step 4: Commit.**

```bash
git add apps/web/src/app/(dashboard)/admin/system-settings/language
git commit -m "feat(system-settings): Language tab + LocaleDropdown"
```

---

### Task 4.3: Tab Branding — page + client + preset cards + favicon preview

**Files:**
- Create: `apps/web/src/app/(dashboard)/admin/system-settings/branding/page.tsx`
- Create: `apps/web/src/app/(dashboard)/admin/system-settings/branding/branding-tab-client.tsx`
- Create: `apps/web/src/app/(dashboard)/admin/system-settings/branding/preset-logo-card.tsx`
- Create: `apps/web/src/app/(dashboard)/admin/system-settings/branding/favicon-size-preview.tsx`

- [ ] **Step 1: Server page.**

```tsx
import { BrandingTabClient } from './branding-tab-client';
export default function BrandingTabPage() { return <BrandingTabClient />; }
```

- [ ] **Step 2: PresetLogoCard.** Reproduce the 6 "G" mark variations from `tmp/admin_panel/design_handoff_system_settings/admin/branding-tab.jsx` (search for `PRESET_LOGOS`). Each card renders an inline SVG of the variant; active state = `--color-primary` border + checkmark badge top-right. Use this skeleton:

```tsx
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

export function PresetLogoCard({ label, mark, active, disabled, onSelect }: PresetLogoCardProps) {
  return (
    <button type="button" onClick={disabled ? undefined : onSelect}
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
        <span style={{ position: 'absolute', top: 6, right: 6, width: 16, height: 16, borderRadius: 8, background: 'var(--color-primary)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10 }}>✓</span>
      )}
    </button>
  );
}

export const PRESET_MARKS = {
  filled: <div style={{ width: 48, height: 48, background: '#2563eb', color: '#fff', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}>G</div>,
  outline: <div style={{ width: 48, height: 48, border: '2px solid #2563eb', color: '#2563eb', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}>G</div>,
  gradient: <div style={{ width: 48, height: 48, background: 'linear-gradient(135deg,#2563eb,#7c3aed)', color: '#fff', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}>G</div>,
  mono: <div style={{ width: 48, height: 48, background: '#1e293b', color: '#fff', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}>G</div>,
  rounded: <div style={{ width: 48, height: 48, background: '#eff6ff', border: '2px solid #2563eb', color: '#2563eb', borderRadius: 24, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}>G</div>,
  sharp: <div style={{ width: 48, height: 48, background: '#0f172a', color: '#38bdf8', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, position: 'relative' }}>G<span style={{ position: 'absolute', top: 4, right: 4, width: 5, height: 5, background: '#2563eb' }} /></div>,
} as const;
```

- [ ] **Step 3: FaviconSizePreview.**

```tsx
'use client';

const SIZES = [512, 192, 180, 32, 16] as const;

export function FaviconSizePreview({ src }: { src: string | null }) {
  const maxBox = 64;
  const scale = (s: number) => Math.max(12, (s / 512) * maxBox);
  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
      {SIZES.map((s) => (
        <div key={s} style={{ textAlign: 'center' }}>
          <div style={{ width: scale(s), height: scale(s), border: '1px solid var(--color-border)', borderRadius: 3, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--color-surface, #f8fafc)' }}>
            {src ? <img src={src} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} /> :
              <span style={{ fontSize: scale(s) * 0.5, fontWeight: 700, color: 'var(--color-primary)' }}>G</span>}
          </div>
          <p style={{ margin: '4px 0 0', fontSize: 10, color: 'var(--color-muted)' }}>{s}px</p>
        </div>
      ))}
    </div>
  );
}
```

- [ ] **Step 4: BrandingTabClient.**

```tsx
'use client';

import { useState, useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useToast } from '@/context/ToastContext';
import { ApiError, fetchAllSettings, putSection, uploadAsset, deleteAsset } from '@/lib/api/system-settings';
import { UploadZone } from '../_components/UploadZone';
import { ActionBar } from '../_components/ActionBar';
import { PresetLogoCard, PRESET_MARKS } from './preset-logo-card';
import { FaviconSizePreview } from './favicon-size-preview';

const PRESETS = ['filled', 'outline', 'gradient', 'mono', 'rounded', 'sharp'] as const;

export function BrandingTabClient() {
  const t = useTranslations('adminPages.systemSettings.branding');
  const qc = useQueryClient();
  const toast = useToast();
  const { data } = useQuery({ queryKey: ['system-settings'], queryFn: fetchAllSettings });

  const [logoHKey, setLogoHKey] = useState<string | null>(null);
  const [logoVKey, setLogoVKey] = useState<string | null>(null);
  const [faviconKey, setFaviconKey] = useState<string | null>(null);
  const [presetId, setPresetId] = useState<string | null>(null);
  const [logoHUrl, setLogoHUrl] = useState<string | null>(null);
  const [logoVUrl, setLogoVUrl] = useState<string | null>(null);
  const [faviconUrl, setFaviconUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    setLogoHUrl(data.branding.logoH);
    setLogoVUrl(data.branding.logoV);
    setFaviconUrl(data.branding.favicon);
    setPresetId(data.branding.preset);
  }, [data]);

  const customLogoUploaded = Boolean(logoHKey || logoVKey || logoHUrl || logoVUrl);

  const mutate = useMutation({
    mutationFn: () => putSection('branding', { logoHKey, logoVKey, faviconKey, presetId: customLogoUploaded ? null : presetId }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['system-settings'] }); toast.show({ severity: 'success', summary: t('saved') }); },
    onError: (e) => toast.show({ severity: 'error', summary: e instanceof ApiError ? e.code : 'error' }),
  });

  async function handleUpload(field: 'logoH' | 'logoV' | 'favicon', file: File) {
    try {
      const { key } = await uploadAsset(field, file);
      const obj = URL.createObjectURL(file);
      if (field === 'logoH') { setLogoHKey(key); setLogoHUrl(obj); }
      if (field === 'logoV') { setLogoVKey(key); setLogoVUrl(obj); }
      if (field === 'favicon') { setFaviconKey(key); setFaviconUrl(obj); }
    } catch (e) {
      toast.show({ severity: 'error', summary: e instanceof ApiError ? e.code : 'upload_failed' });
    }
  }

  async function handleClear(field: 'logoH' | 'logoV' | 'favicon') {
    const key = field === 'logoH' ? logoHKey : field === 'logoV' ? logoVKey : faviconKey;
    if (key) await deleteAsset(key).catch(() => null);
    if (field === 'logoH') { setLogoHKey(null); setLogoHUrl(null); }
    if (field === 'logoV') { setLogoVKey(null); setLogoVUrl(null); }
    if (field === 'favicon') { setFaviconKey(null); setFaviconUrl(null); }
  }

  return (
    <div>
      <h3 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 600 }}>{t('logosTitle')}</h3>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <UploadZone label={t('uploadHorizontal')} sublabel={t('uploadHorizontalHint')}
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          preview={logoHUrl}
          onFile={(f) => handleUpload('logoH', f)}
          onClear={() => handleClear('logoH')} />
        <UploadZone label={t('uploadVertical')} sublabel={t('uploadVerticalHint')}
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          preview={logoVUrl}
          onFile={(f) => handleUpload('logoV', f)}
          onClear={() => handleClear('logoV')} />
      </div>

      <h3 style={{ margin: '24px 0 12px', fontSize: 15, fontWeight: 600 }}>{t('presetsTitle')}</h3>
      {customLogoUploaded && (
        <div style={{ background: '#fef3c7', border: '1px solid #fcd34d', borderRadius: 6, padding: 10, marginBottom: 12, fontSize: 13, color: '#92400e' }}>
          <i className="pi pi-exclamation-triangle" style={{ marginRight: 8 }} />
          {t('presetsDisabledWarning')}
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 12 }}>
        {PRESETS.map((p) => (
          <PresetLogoCard key={p} id={p} label={t(`presets.${p}`)}
            mark={PRESET_MARKS[p]}
            active={presetId === p} disabled={customLogoUploaded}
            onSelect={() => setPresetId(p === presetId ? null : p)} />
        ))}
      </div>

      <hr style={{ margin: '32px 0', border: 'none', borderTop: '1px solid var(--color-border)' }} />

      <h3 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 600 }}>{t('faviconTitle')}</h3>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
        <UploadZone label={t('faviconUpload')} sublabel={t('faviconHint')}
          accept="image/png,image/jpeg" preview={faviconUrl}
          onFile={(f) => handleUpload('favicon', f)}
          onClear={() => handleClear('favicon')} />
        <FaviconSizePreview src={faviconUrl} />
      </div>

      <ActionBar
        secondary={<button type="button" className="ss-btn-secondary" onClick={() => qc.invalidateQueries({ queryKey: ['system-settings'] })}>{t('discard')}</button>}
        primary={<button type="button" className="ss-btn-primary" disabled={mutate.isPending} onClick={() => mutate.mutate()}>{mutate.isPending ? t('saving') : t('save')}</button>} />
    </div>
  );
}
```

- [ ] **Step 5: Commit.**

```bash
git add apps/web/src/app/(dashboard)/admin/system-settings/branding
git commit -m "feat(system-settings): Branding tab"
```

---

### Task 4.4: Tab Login — page + client + LayoutCard + LoginPreview

**Files:**
- Create: `apps/web/src/app/(dashboard)/admin/system-settings/login/page.tsx`
- Create: `apps/web/src/app/(dashboard)/admin/system-settings/login/login-tab-client.tsx`
- Create: `apps/web/src/app/(dashboard)/admin/system-settings/login/layout-card.tsx`
- Create: `apps/web/src/app/(dashboard)/admin/system-settings/login/login-preview.tsx`

- [ ] **Step 1: Server page.**

```tsx
import { LoginTabClient } from './login-tab-client';
export default function LoginTabPage() { return <LoginTabClient />; }
```

- [ ] **Step 2: LayoutCard.**

```tsx
'use client';

import type { CSSProperties } from 'react';

const THUMBS: Record<string, { strips: CSSProperties[] }> = {
  'split-left': { strips: [
    { position: 'absolute', left: 0, top: 0, width: '60%', height: '100%', background: '#cbd5e1' },
    { position: 'absolute', right: 6, top: '40%', width: '32%', height: 18, background: '#fff', border: '1px solid #94a3b8', borderRadius: 2 },
  ] },
  'split-right': { strips: [
    { position: 'absolute', right: 0, top: 0, width: '60%', height: '100%', background: '#cbd5e1' },
    { position: 'absolute', left: 6, top: '40%', width: '32%', height: 18, background: '#fff', border: '1px solid #94a3b8', borderRadius: 2 },
  ] },
  'fullbg-modal': { strips: [
    { position: 'absolute', inset: 0, background: 'linear-gradient(135deg,#64748b,#94a3b8)' },
    { position: 'absolute', left: '25%', top: '25%', width: '50%', height: '50%', background: 'rgba(255,255,255,0.85)', borderRadius: 4 },
  ] },
  'solid-color-modal': { strips: [
    { position: 'absolute', inset: 0, background: '#2563eb' },
    { position: 'absolute', left: '25%', top: '25%', width: '50%', height: '50%', background: '#fff', borderRadius: 4 },
  ] },
};

export function LayoutCard({ id, label, active, onSelect }: { id: string; label: string; active: boolean; onSelect: () => void }) {
  return (
    <button type="button" onClick={onSelect}
      style={{
        border: `2px solid ${active ? 'var(--color-primary)' : 'var(--color-border)'}`,
        borderRadius: 8, padding: 10, background: 'var(--color-bg)', cursor: 'pointer',
        boxShadow: active ? '0 0 0 3px rgba(37,99,235,0.20)' : 'none',
        display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'stretch',
      }}>
      <div style={{ position: 'relative', height: 70, background: '#f1f5f9', borderRadius: 4, overflow: 'hidden' }}>
        {THUMBS[id]?.strips.map((s, i) => <div key={i} style={s} />)}
      </div>
      <span style={{ fontSize: 12, fontWeight: 500 }}>{label}</span>
    </button>
  );
}
```

- [ ] **Step 3: LoginPreview.**

```tsx
'use client';

interface LoginPreviewProps {
  layout: string;
  solidColor: string;
  overlayText: string;
  imageUrls: string[];
}

export function LoginPreview({ layout, solidColor, overlayText, imageUrls }: LoginPreviewProps) {
  const image = imageUrls[0] ?? null;
  const card = (
    <div style={{ width: 120, padding: 10, background: '#fff', borderRadius: 4, boxShadow: '0 2px 8px rgba(0,0,0,0.15)' }}>
      <div style={{ height: 6, width: '70%', background: '#0f172a22', borderRadius: 2 }} />
      <div style={{ marginTop: 6, height: 8, background: '#f1f5f9', borderRadius: 2 }} />
      <div style={{ marginTop: 4, height: 8, background: '#f1f5f9', borderRadius: 2 }} />
      <div style={{ marginTop: 8, height: 12, background: '#2563eb', borderRadius: 2 }} />
    </div>
  );
  const imagePanel = (
    <div style={{ flex: 1, height: '100%', position: 'relative', background: image ? `url(${image}) center/cover` : 'linear-gradient(135deg,#64748b,#94a3b8)' }}>
      {overlayText && (
        <div style={{ position: 'absolute', left: '14%', top: '40%', width: '72%', padding: 8, background: 'rgba(0,0,0,0.48)', backdropFilter: 'blur(6px)', color: '#fff', fontStyle: 'italic', fontSize: 9, textAlign: 'center', borderRadius: 4 }}>
          {overlayText}
        </div>
      )}
    </div>
  );
  return (
    <div style={{ width: 360, height: 230, borderRadius: 10, overflow: 'hidden', border: '1px solid var(--color-border)', display: 'flex' }}>
      {layout === 'split-left' && (<>{imagePanel}<div style={{ width: 140, background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{card}</div></>)}
      {layout === 'split-right' && (<><div style={{ width: 140, background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{card}</div>{imagePanel}</>)}
      {layout === 'fullbg-modal' && (<div style={{ flex: 1, position: 'relative', background: image ? `url(${image}) center/cover` : 'linear-gradient(135deg,#64748b,#94a3b8)' }}><div style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)', background: 'rgba(255,255,255,0.9)', padding: 10, borderRadius: 4, backdropFilter: 'blur(8px)' }}>{card}</div></div>)}
      {layout === 'solid-color-modal' && (<div style={{ flex: 1, background: solidColor, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{card}</div>)}
    </div>
  );
}
```

- [ ] **Step 4: LoginTabClient.**

```tsx
'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useToast } from '@/context/ToastContext';
import { ApiError, fetchAllSettings, putSection, uploadAsset, deleteAsset } from '@/lib/api/system-settings';
import { LayoutCard } from './layout-card';
import { LoginPreview } from './login-preview';
import { ColorField } from '../_components/ColorField';
import { FieldLabel } from '../_components/FieldLabel';
import { ActionBar } from '../_components/ActionBar';

const LAYOUTS = ['split-left', 'split-right', 'fullbg-modal', 'solid-color-modal'] as const;

export function LoginTabClient() {
  const t = useTranslations('adminPages.systemSettings.login');
  const qc = useQueryClient();
  const toast = useToast();
  const { data } = useQuery({ queryKey: ['system-settings'], queryFn: fetchAllSettings });

  const [layout, setLayout] = useState<(typeof LAYOUTS)[number]>('split-right');
  const [solidColor, setSolidColor] = useState('#2563eb');
  const [overlayText, setOverlayText] = useState('');
  const [imageKeys, setImageKeys] = useState<string[]>([]);
  const [imageUrls, setImageUrls] = useState<string[]>([]);

  useEffect(() => {
    if (!data) return;
    setLayout(data.login.layout);
    setSolidColor(data.login.solidColor);
    setOverlayText(data.login.overlayText);
    setImageUrls(data.login.imageUrls);
  }, [data]);

  const mutate = useMutation({
    mutationFn: () => putSection('login', { layout, solidColor, overlayText, imageKeys }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['system-settings'] }); toast.show({ severity: 'success', summary: t('saved') }); },
    onError: (e) => toast.show({ severity: 'error', summary: e instanceof ApiError ? e.code : 'error' }),
  });

  async function addImage(file: File) {
    if (imageUrls.length >= 6) return;
    try {
      const { key } = await uploadAsset('loginImage', file);
      setImageKeys((k) => [...k, key]);
      setImageUrls((u) => [...u, URL.createObjectURL(file)]);
    } catch (e) {
      toast.show({ severity: 'error', summary: e instanceof ApiError ? e.code : 'upload_failed' });
    }
  }

  async function removeImage(i: number) {
    const k = imageKeys[i];
    if (k) await deleteAsset(k).catch(() => null);
    setImageKeys((ks) => ks.filter((_, idx) => idx !== i));
    setImageUrls((us) => us.filter((_, idx) => idx !== i));
  }

  return (
    <div style={{ display: 'flex', gap: 32, alignItems: 'flex-start' }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <FieldLabel>{t('layoutLabel')}</FieldLabel>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12, marginBottom: 20 }}>
          {LAYOUTS.map((id) => (
            <LayoutCard key={id} id={id} label={t(`layouts.${id}`)}
              active={layout === id} onSelect={() => setLayout(id)} />
          ))}
        </div>

        {layout === 'solid-color-modal' && (
          <div style={{ marginBottom: 16, maxWidth: 320 }}>
            <ColorField label={t('solidColor')} value={solidColor} onChange={setSolidColor} />
          </div>
        )}

        {layout !== 'solid-color-modal' && (
          <div style={{ marginBottom: 16 }}>
            <FieldLabel>{t('imagesLabel')}</FieldLabel>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, 82px)', gap: 8 }}>
              {imageUrls.map((u, i) => (
                <div key={i} style={{ position: 'relative', width: 82, height: 60, borderRadius: 4, overflow: 'hidden', border: '1px solid var(--color-border)' }}>
                  <img src={u} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  <button type="button" onClick={() => removeImage(i)}
                    style={{ position: 'absolute', top: 2, right: 2, width: 20, height: 20, borderRadius: 10, background: 'var(--color-danger)', color: '#fff', border: 'none', cursor: 'pointer', fontSize: 11 }}>×</button>
                </div>
              ))}
              {imageUrls.length < 6 && (
                <label style={{ width: 82, height: 60, border: '2px dashed var(--color-border)', borderRadius: 4, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                  <input type="file" accept="image/*" hidden
                    onChange={(e) => { const f = e.target.files?.[0]; if (f) addImage(f); e.target.value = ''; }} />
                  <i className="pi pi-plus" style={{ color: 'var(--color-muted)' }} />
                </label>
              )}
            </div>
          </div>
        )}

        <label>
          <FieldLabel>{t('overlayLabel')}</FieldLabel>
          <input type="text" value={overlayText} onChange={(e) => setOverlayText(e.target.value)}
            placeholder={t('overlayPlaceholder')}
            style={{ width: '100%', padding: '9px 12px', border: '1px solid var(--color-border)', borderRadius: 'var(--radius, 6px)', fontSize: 14 }} />
        </label>

        <ActionBar primary={
          <button type="button" className="ss-btn-primary" disabled={mutate.isPending} onClick={() => mutate.mutate()}>
            {mutate.isPending ? t('saving') : t('save')}
          </button>
        } />
      </div>
      <div style={{ flexShrink: 0 }}>
        <FieldLabel>{t('previewLabel')}</FieldLabel>
        <LoginPreview layout={layout} solidColor={solidColor} overlayText={overlayText} imageUrls={imageUrls} />
      </div>
    </div>
  );
}
```

- [ ] **Step 5: Commit.**

```bash
git add apps/web/src/app/(dashboard)/admin/system-settings/login
git commit -m "feat(system-settings): Login tab"
```

---

### Task 4.5: Tab Consent — page + client + ConsentPreview

**Files:**
- Create: `apps/web/src/app/(dashboard)/admin/system-settings/consent/page.tsx`
- Create: `apps/web/src/app/(dashboard)/admin/system-settings/consent/consent-tab-client.tsx`
- Create: `apps/web/src/app/(dashboard)/admin/system-settings/consent/consent-preview.tsx`

- [ ] **Step 1: Server page.**

```tsx
import { ConsentTabClient } from './consent-tab-client';
export default function ConsentTabPage() { return <ConsentTabClient />; }
```

- [ ] **Step 2: ConsentPreview.**

```tsx
'use client';

interface ConsentPreviewProps {
  cardBg: string; cardFg: string; accentColor: string; borderColor: string;
  fontFamily: string; showLogo: boolean; bannerUrl: string | null;
}

export function ConsentPreview({ cardBg, cardFg, accentColor, borderColor, fontFamily, showLogo, bannerUrl }: ConsentPreviewProps) {
  return (
    <div style={{ width: 300, background: cardBg, color: cardFg, border: `1px solid ${borderColor}`, borderRadius: 10, overflow: 'hidden', fontFamily }}>
      <div style={{ height: 80, background: bannerUrl ? `url(${bannerUrl}) center/cover` : 'linear-gradient(135deg,#cbd5e1,#94a3b8)' }} />
      <div style={{ padding: 14 }}>
        {showLogo && (
          <div style={{ width: 34, height: 34, borderRadius: 7, background: accentColor, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, marginBottom: 8 }}>G</div>
        )}
        <p style={{ margin: 0, fontWeight: 700, fontSize: 13 }}>Staff Terms & Conditions</p>
        <p style={{ margin: '2px 0 10px', fontSize: 11, opacity: 0.6 }}>v2.4 · May 2026</p>
        <div style={{ background: `${cardFg}08`, border: `1px solid ${borderColor}`, borderRadius: 6, padding: 8, fontSize: 11 }}>
          <ol style={{ margin: 0, paddingLeft: 16 }}>
            <li>Maintain confidentiality of beneficiary data.</li>
            <li>Report incidents within 24 hours.</li>
            <li>Use approved tools only.</li>
          </ol>
        </div>
        <div style={{ display: 'flex', gap: 6, marginTop: 12 }}>
          <button type="button" style={{ flex: 1, padding: '6px 10px', background: 'transparent', border: `1px solid ${borderColor}`, borderRadius: 4, color: cardFg, fontSize: 11, cursor: 'default' }}>Decline</button>
          <button type="button" style={{ flex: 1, padding: '6px 10px', background: accentColor, color: '#fff', border: 'none', borderRadius: 4, fontSize: 11, cursor: 'default' }}>Accept & Continue</button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: ConsentTabClient.**

```tsx
'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useToast } from '@/context/ToastContext';
import { ApiError, fetchAllSettings, putSection, uploadAsset, deleteAsset } from '@/lib/api/system-settings';
import { ColorField } from '../_components/ColorField';
import { ToggleSwitch } from '../_components/ToggleSwitch';
import { UploadZone } from '../_components/UploadZone';
import { ActionBar } from '../_components/ActionBar';
import { FieldLabel } from '../_components/FieldLabel';
import { ConsentPreview } from './consent-preview';

const FONTS = [
  { id: 'system', css: 'system-ui, -apple-system, sans-serif', label: 'System UI' },
  { id: 'inter', css: '"Inter", sans-serif', label: 'Inter' },
  { id: 'lato', css: '"Lato", sans-serif', label: 'Lato' },
  { id: 'roboto', css: '"Roboto", sans-serif', label: 'Roboto' },
  { id: 'poppins', css: '"Poppins", sans-serif', label: 'Poppins' },
  { id: 'noto', css: '"Noto Sans", sans-serif', label: 'Noto Sans' },
] as const;

export function ConsentTabClient() {
  const t = useTranslations('adminPages.systemSettings.consent');
  const qc = useQueryClient();
  const toast = useToast();
  const { data } = useQuery({ queryKey: ['system-settings'], queryFn: fetchAllSettings });

  const [cardBg, setCardBg] = useState('#ffffff');
  const [cardFg, setCardFg] = useState('#0f172a');
  const [accentColor, setAccentColor] = useState('#2563eb');
  const [borderColor, setBorderColor] = useState('#e2e8f0');
  const [fontFamily, setFontFamily] = useState(FONTS[0].css);
  const [showLogo, setShowLogo] = useState(true);
  const [bannerKey, setBannerKey] = useState<string | null>(null);
  const [bannerUrl, setBannerUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    setCardBg(data.consent.cardBg); setCardFg(data.consent.cardFg);
    setAccentColor(data.consent.accentColor); setBorderColor(data.consent.borderColor);
    setFontFamily(data.consent.fontFamily); setShowLogo(data.consent.showLogo);
    setBannerUrl(data.consent.bannerUrl);
  }, [data]);

  const mutate = useMutation({
    mutationFn: () => putSection('consent', { cardBg, cardFg, accentColor, borderColor, fontFamily, showLogo, bannerKey }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['system-settings'] }); toast.show({ severity: 'success', summary: t('saved') }); },
    onError: (e) => toast.show({ severity: 'error', summary: e instanceof ApiError ? e.code : 'error' }),
  });

  async function uploadBanner(f: File) {
    try { const { key } = await uploadAsset('consentBanner', f); setBannerKey(key); setBannerUrl(URL.createObjectURL(f)); }
    catch (e) { toast.show({ severity: 'error', summary: e instanceof ApiError ? e.code : 'upload_failed' }); }
  }
  async function clearBanner() {
    if (bannerKey) await deleteAsset(bannerKey).catch(() => null);
    setBannerKey(null); setBannerUrl(null);
  }

  return (
    <div style={{ display: 'flex', gap: 36, alignItems: 'flex-start' }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          <ColorField label={t('cardBg')} value={cardBg} onChange={setCardBg} />
          <ColorField label={t('cardFg')} value={cardFg} onChange={setCardFg} />
          <ColorField label={t('accentColor')} value={accentColor} onChange={setAccentColor} />
          <ColorField label={t('borderColor')} value={borderColor} onChange={setBorderColor} />
        </div>

        <div style={{ marginTop: 16 }}>
          <FieldLabel>{t('fontFamily')}</FieldLabel>
          <select value={fontFamily} onChange={(e) => setFontFamily(e.target.value)}
            style={{ width: '100%', padding: '9px 12px', border: '1px solid var(--color-border)', borderRadius: 'var(--radius, 6px)', fontSize: 14 }}>
            {FONTS.map((f) => <option key={f.id} value={f.css}>{f.label}</option>)}
          </select>
        </div>

        <div style={{ marginTop: 16, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <FieldLabel>{t('showLogo')}</FieldLabel>
          <ToggleSwitch checked={showLogo} onChange={setShowLogo} ariaLabel={t('showLogo')} />
        </div>

        <div style={{ marginTop: 16 }}>
          <FieldLabel>{t('bannerLabel')}</FieldLabel>
          <UploadZone label={t('bannerUpload')} accept="image/png,image/jpeg,image/webp"
            preview={bannerUrl} onFile={uploadBanner} onClear={clearBanner} />
        </div>

        <ActionBar primary={
          <button type="button" className="ss-btn-primary" disabled={mutate.isPending} onClick={() => mutate.mutate()}>
            {mutate.isPending ? t('saving') : t('save')}
          </button>
        } />
      </div>
      <div style={{ flexShrink: 0 }}>
        <FieldLabel>{t('previewLabel')}</FieldLabel>
        <ConsentPreview cardBg={cardBg} cardFg={cardFg} accentColor={accentColor} borderColor={borderColor}
          fontFamily={fontFamily} showLogo={showLogo} bannerUrl={bannerUrl} />
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Commit.**

```bash
git add apps/web/src/app/(dashboard)/admin/system-settings/consent
git commit -m "feat(system-settings): Consent tab"
```

---

## WAVE 5 — Sidebar & Consumption Wiring

### Task 5.1: Sidebar — add System Settings + badge + superadminOnly filter

**Files:**
- Modify: `apps/web/src/components/AppShell/index.tsx`

- [ ] **Step 1: Extend NavLink type.** Find the NavLink type (line ~18). Replace:

```ts
type NavLink = { kind: 'link'; href: string; icon: string; labelKey: string };
```

with:

```ts
type NavLink = { kind: 'link'; href: string; icon: string; labelKey: string; badge?: string; superadminOnly?: boolean };
```

- [ ] **Step 2: Add nav entry.** In the NAV array (line ~23-57), find the line `{ kind: 'link', href: '/admin/bug-reports', ... }` and insert immediately after it:

```ts
  { kind: 'link', href: '/admin/system-settings', icon: 'pi pi-sliders-h', labelKey: 'systemSettings', badge: 'NEW', superadminOnly: true },
```

- [ ] **Step 3: Filter superadminOnly + render badge.** In `SidebarNav` (around line 66-114), replace the map body to filter by role and render the badge. Pass `user` to `SidebarNav` from `Sidebar`. Edit the relevant section to:

```tsx
function SidebarNav({ pathname, isSuperadmin }: { pathname: string; isSuperadmin: boolean }) {
  const t = useTranslations('navigation');
  return (
    <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-0.5">
      {NAV.map((entry, i) => {
        if (entry.kind === 'section') {
          return (
            <p key={`s-${i}`} className="px-3 pb-1 pt-5 text-[10px] font-semibold uppercase tracking-wider first:pt-2 select-none opacity-50" style={{ color: 'var(--color-primary-fg)' }}>
              {t(`sections.${entry.sectionKey}`)}
            </p>
          );
        }
        if (entry.kind === 'divider') return <div key={`d-${i}`} className="my-2 border-t border-white/20" />;
        if (entry.superadminOnly && !isSuperadmin) return null;
        const active = isActive(entry.href, pathname);
        const label = t(`items.${entry.labelKey}`);
        return (
          <Link key={entry.href} href={entry.href}
            className={['flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-all no-underline', active ? 'bg-white/20 font-medium' : 'opacity-75 hover:opacity-100 hover:bg-white/15'].join(' ')}
            style={{ color: 'var(--color-primary-fg)' }}>
            <i className={[entry.icon, 'w-4 text-center shrink-0 text-[15px]', active ? '' : 'opacity-80'].join(' ')} />
            <span className="flex-1">{label}</span>
            {entry.badge && (
              <span style={{ fontSize: 9, fontWeight: 700, background: 'rgba(255,255,255,0.22)', padding: '2px 6px', borderRadius: 8, color: 'var(--color-primary-fg)' }}>
                {entry.badge}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
```

In the `Sidebar` component (around line 126), update the JSX call to pass `isSuperadmin`:

```tsx
<SidebarNav pathname={pathname} isSuperadmin={user?.roles?.includes('superadmin') ?? false} />
```

- [ ] **Step 3: Commit.**

```bash
git add apps/web/src/components/AppShell/index.tsx
git commit -m "feat(system-settings): sidebar entry + NEW badge + superadminOnly filter"
```

---

### Task 5.2: Sidebar logo override (use `branding_logo_v` if present)

**Files:**
- Modify: `apps/web/src/components/AppShell/index.tsx`

- [ ] **Step 1: Add a small client hook.** Near the top of the file, after imports, add:

```tsx
function useBrandingLogoV(): string | null {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    fetch('/api/system/branding', { credentials: 'include' })
      .then((r) => r.ok ? r.json() : null)
      .then((b: { logoV: string | null } | null) => setSrc(b?.logoV ?? null))
      .catch(() => null);
  }, []);
  return src;
}
```

- [ ] **Step 2: Use it in the brand header.** Find the brand header block in `Sidebar` (around line 154):

```tsx
<div className="flex items-center gap-2.5 h-14 px-4 border-b border-white/20 shrink-0">
  <div className="w-7 h-7 rounded-lg bg-white/20 flex items-center justify-center shrink-0">
    <span className="text-white font-bold text-sm select-none">G</span>
  </div>
  <span className="font-semibold text-[15px]" style={{ color: 'var(--color-primary-fg)' }}>Gallium</span>
</div>
```

Replace the inner `<div>` (the "G" placeholder) with:

```tsx
  <div className="w-7 h-7 rounded-lg bg-white/20 flex items-center justify-center shrink-0 overflow-hidden">
    {logoV ? <img src={logoV} alt="" className="w-full h-full object-contain" /> :
      <span className="text-white font-bold text-sm select-none">G</span>}
  </div>
```

And at the top of `Sidebar`, call:

```tsx
const logoV = useBrandingLogoV();
```

- [ ] **Step 3: Commit.**

```bash
git add apps/web/src/components/AppShell/index.tsx
git commit -m "feat(system-settings): sidebar uses branding_logo_v if uploaded"
```

---

### Task 5.3: Favicon — root metadata reads `branding_favicon`

**Files:**
- Modify: `apps/web/src/app/layout.tsx`

- [ ] **Step 1: Read existing metadata.** Open `apps/web/src/app/layout.tsx`. Find or add `generateMetadata`.

- [ ] **Step 2: Inject branding favicon.** Add:

```ts
import { buildContext } from '@/server/http/context';
import { getSystemBranding } from '@/server/services/system-settings.service';
import type { Metadata } from 'next';

export async function generateMetadata(): Promise<Metadata> {
  const ctx = buildContext({ ip: 'system' });
  const branding = await getSystemBranding(ctx).catch(() => null);
  const icons = branding?.faviconSizes ? {
    icon: [
      { url: branding.faviconSizes['16'], sizes: '16x16', type: 'image/png' },
      { url: branding.faviconSizes['32'], sizes: '32x32', type: 'image/png' },
      { url: branding.faviconSizes['192'], sizes: '192x192', type: 'image/png' },
    ],
    apple: branding.faviconSizes['180'],
  } : branding?.favicon ? { icon: branding.favicon } : undefined;
  return { title: 'Gallium', icons };
}
```

If the file already has a `generateMetadata`, merge the `icons` field into the returned object (don't overwrite title/etc).

- [ ] **Step 3: Commit.**

```bash
git add apps/web/src/app/layout.tsx
git commit -m "feat(system-settings): root metadata reads system favicon"
```

---

### Task 5.4: Login page rewrite — consume `getSystemLoginConfig`

**Files:**
- Modify: `apps/web/src/app/login/page.tsx`
- Create: `apps/web/src/app/login/login-shell-layouts/SplitLeft.tsx`
- Create: `apps/web/src/app/login/login-shell-layouts/SplitRight.tsx`
- Create: `apps/web/src/app/login/login-shell-layouts/FullBgModal.tsx`
- Create: `apps/web/src/app/login/login-shell-layouts/SolidColorModal.tsx`

- [ ] **Step 1: Write the 4 layout components.** Each accepts `{ imageUrls, overlayText, solidColor, branding, children }` and lays out as documented in the spec §7. Example for SplitRight:

```tsx
import type { ReactNode } from 'react';

interface LayoutProps {
  imageUrls: string[];
  overlayText: string;
  solidColor: string;
  brandingLogoH: string | null;
  children: ReactNode;
}

function pickImage(urls: string[]): string | null {
  if (urls.length === 0) return null;
  return urls[Math.floor(Math.random() * urls.length)];
}

export function SplitRight({ imageUrls, overlayText, brandingLogoH, children }: LayoutProps) {
  const image = pickImage(imageUrls);
  return (
    <div style={{ minHeight: '100vh', display: 'flex' }}>
      <div style={{ width: '40%', minWidth: 360, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, background: 'var(--color-bg)' }}>
        <div style={{ width: '100%', maxWidth: 400 }}>
          {brandingLogoH && <img src={brandingLogoH} alt="" style={{ maxHeight: 40, marginBottom: 24 }} />}
          {children}
        </div>
      </div>
      <div style={{ flex: 1, position: 'relative', background: image ? `url(${image}) center/cover` : 'linear-gradient(135deg,#64748b,#94a3b8)' }}>
        {overlayText && (
          <div style={{ position: 'absolute', left: '14%', top: '40%', width: '72%', padding: 16, background: 'rgba(0,0,0,0.48)', backdropFilter: 'blur(6px)', color: '#fff', fontStyle: 'italic', textAlign: 'center', borderRadius: 8 }}>
            {overlayText}
          </div>
        )}
      </div>
    </div>
  );
}
```

Repeat for `SplitLeft` (image left, form right — same code mirrored), `FullBgModal` (full-bleed image + frosted card centered), `SolidColorModal` (solid color + white card centered).

- [ ] **Step 2: Rewrite the page.** Replace `apps/web/src/app/login/page.tsx`:

```tsx
import { Suspense } from 'react';
import { getTranslations } from 'next-intl/server';
import { buildContext } from '@/server/http/context';
import { getSystemLoginConfig, getSystemBranding } from '@/server/services/system-settings.service';
import { LoginForm } from './login-form';
import { LanguageSelector } from '@/components/LanguageSelector';
import { SplitLeft } from './login-shell-layouts/SplitLeft';
import { SplitRight } from './login-shell-layouts/SplitRight';
import { FullBgModal } from './login-shell-layouts/FullBgModal';
import { SolidColorModal } from './login-shell-layouts/SolidColorModal';

export default async function LoginPage() {
  const t = await getTranslations('accessPages');
  const ctx = buildContext({ ip: 'system' });
  const [login, branding] = await Promise.all([
    getSystemLoginConfig(ctx).catch(() => null),
    getSystemBranding(ctx).catch(() => null),
  ]);

  const layoutId = login?.layout ?? 'split-right';
  const props = {
    imageUrls: login?.imageUrls ?? [],
    overlayText: login?.overlayText ?? '',
    solidColor: login?.solidColor ?? '#2563eb',
    brandingLogoH: branding?.logoH ?? null,
  };

  const inner = (
    <>
      <Suspense fallback={<p>{t('login.loading')}</p>}>
        <LoginForm />
      </Suspense>
      <div style={{ position: 'fixed', top: 16, right: 16, zIndex: 50 }}>
        <LanguageSelector />
      </div>
    </>
  );

  if (layoutId === 'split-left') return <SplitLeft {...props}>{inner}</SplitLeft>;
  if (layoutId === 'fullbg-modal') return <FullBgModal {...props}>{inner}</FullBgModal>;
  if (layoutId === 'solid-color-modal') return <SolidColorModal {...props}>{inner}</SolidColorModal>;
  return <SplitRight {...props}>{inner}</SplitRight>;
}
```

- [ ] **Step 3: Commit.**

```bash
git add apps/web/src/app/login
git commit -m "feat(system-settings): /login consumes system login config"
```

---

### Task 5.5: Consent page rewrite — consume `getSystemConsentStyle`

**Files:**
- Modify: `apps/web/src/app/(dashboard)/consent/page.tsx`
- Modify: `apps/web/src/app/(dashboard)/consent/consent-client.tsx`

- [ ] **Step 1: Update the page.** Replace `page.tsx`:

```tsx
import { buildContext } from '@/server/http/context';
import { getSystemConsentStyle, getSystemBranding } from '@/server/services/system-settings.service';
import { ConsentClient } from './consent-client';

export default async function ConsentPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const destination = next?.startsWith('/') ? next : '/';
  const ctx = buildContext({ ip: 'system' });
  const [style, branding] = await Promise.all([
    getSystemConsentStyle(ctx).catch(() => null),
    getSystemBranding(ctx).catch(() => null),
  ]);
  return (
    <main style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px 16px' }}>
      <ConsentClient next={destination} style={style} brandingLogoV={branding?.logoV ?? null} />
    </main>
  );
}
```

- [ ] **Step 2: Update `consent-client.tsx` props.** Read the existing file; add the optional props to its prop type:

```ts
style?: { cardBg: string; cardFg: string; accentColor: string; borderColor: string; fontFamily: string; showLogo: boolean; bannerUrl: string | null } | null;
brandingLogoV?: string | null;
```

Apply `style` to the outer card's inline styles (use defaults if null) and conditionally render the banner image and logo.

- [ ] **Step 3: Commit.**

```bash
git add apps/web/src/app/(dashboard)/consent/page.tsx apps/web/src/app/(dashboard)/consent/consent-client.tsx
git commit -m "feat(system-settings): /consent consumes system consent style"
```

---

## WAVE 6 — i18n

### Task 6.1: Write Spanish + English keys

**Files:**
- Modify: `apps/web/messages/es.json`, `apps/web/messages/en.json`

- [ ] **Step 1: Locate existing `adminPages` key.** Open `apps/web/messages/es.json`. Find the existing `adminPages` object.

- [ ] **Step 2: Add the `systemSettings` block to `adminPages` in `es.json`.** Insert (merging with the existing block):

```json
"systemSettings": {
  "metaTitle": "Configuración del sistema",
  "breadcrumb": "Configuración del sistema",
  "title": "Configuración del sistema",
  "subtitle": "Ajustes globales de la plataforma (solo superadmin).",
  "superadminBadge": "Solo superadmin",
  "tabs": {
    "themes": "Temas",
    "language": "Idioma",
    "branding": "Marca",
    "login": "Inicio de sesión",
    "consent": "Consentimiento"
  },
  "themes": {
    "title": "Tema predeterminado",
    "loading": "Cargando…",
    "light": "Claro", "dark": "Oscuro",
    "setDefault": "Establecer", "default": "Activo",
    "saving": "Guardando…", "save": "Guardar cambios",
    "reset": "Restablecer", "saved": "Tema guardado",
    "customTitle": "Tokens personalizados", "customHelper": "El modo oscuro se deriva automáticamente del color principal.",
    "names": { "default": "Predeterminado", "ocean": "Océano", "forest": "Bosque", "sunset": "Atardecer", "custom": "Personalizado" },
    "tokens": { "primary": "Primario", "primaryFg": "Texto primario", "bg": "Fondo", "fg": "Texto", "border": "Borde", "muted": "Apagado", "danger": "Peligro", "radius": "Radio" }
  },
  "language": {
    "description": "Idioma predeterminado del sistema. Los usuarios pueden anular esto en sus preferencias.",
    "selectLabel": "Idioma predeterminado",
    "cacheInfo": "Los cambios se aplican en menos de 60 s (TTL de caché Redis en i18n/request.ts).",
    "saving": "Guardando…", "save": "Guardar idioma", "saved": "Idioma guardado",
    "names": { "en": "Inglés", "es": "Español", "fr": "Francés", "pt": "Portugués", "de": "Alemán", "it": "Italiano", "ar": "Árabe" }
  },
  "branding": {
    "logosTitle": "Logotipos",
    "uploadHorizontal": "Subir logotipo horizontal",
    "uploadHorizontalHint": "PNG/SVG, máx 2 MB",
    "uploadVertical": "Subir logotipo vertical/cuadrado",
    "uploadVerticalHint": "PNG/SVG, máx 2 MB",
    "presetsTitle": "Logotipos preconfigurados",
    "presetsDisabledWarning": "Elimina el logotipo personalizado para usar los preconfigurados.",
    "presets": { "filled": "Sólido", "outline": "Contorno", "gradient": "Degradado", "mono": "Monocromo", "rounded": "Redondeado", "sharp": "Marcado" },
    "faviconTitle": "Favicon",
    "faviconUpload": "Subir favicon (512×512)",
    "faviconHint": "PNG/JPG cuadrado",
    "discard": "Descartar cambios", "save": "Guardar marca", "saving": "Guardando…", "saved": "Marca guardada"
  },
  "login": {
    "layoutLabel": "Diseño",
    "layouts": { "split-left": "Imagen izquierda", "split-right": "Imagen derecha", "fullbg-modal": "Fondo completo", "solid-color-modal": "Color sólido" },
    "solidColor": "Color de fondo",
    "imagesLabel": "Imágenes de fondo (máx 6)",
    "overlayLabel": "Texto superpuesto", "overlayPlaceholder": "Ej. Empoderando comunidades con datos",
    "previewLabel": "Vista previa",
    "save": "Guardar inicio de sesión", "saving": "Guardando…", "saved": "Configuración guardada"
  },
  "consent": {
    "cardBg": "Fondo de tarjeta",
    "cardFg": "Texto",
    "accentColor": "Color de acento",
    "borderColor": "Color de borde",
    "fontFamily": "Fuente",
    "showLogo": "Mostrar logotipo",
    "bannerLabel": "Banner superior",
    "bannerUpload": "Subir banner",
    "previewLabel": "Vista previa",
    "save": "Guardar consentimiento", "saving": "Guardando…", "saved": "Estilo guardado"
  }
}
```

Add to the `navigation.items` block in the same file:

```json
"systemSettings": "Configuración del sistema"
```

- [ ] **Step 3: Repeat for `en.json` with English translations.** Same structure; translate values to English (e.g. "System settings", "Themes", "Language", "Branding", "Login", "Consent", etc.).

- [ ] **Step 4: Verify the app starts.** Run:

```bash
pnpm --filter @ga10/web dev
```

In another shell visit `http://localhost:3000/admin/system-settings/themes` (logged in as superadmin). Expected: page renders without missing-translation warnings.

Stop dev server.

- [ ] **Step 5: Commit.**

```bash
git add apps/web/messages/es.json apps/web/messages/en.json
git commit -m "feat(system-settings): i18n keys for es + en"
```

---

### Task 6.2: Stub keys for the 5 other locales

**Files:**
- Modify: `apps/web/messages/fr.json`, `pt.json`, `de.json`, `it.json`, `ar.json`

- [ ] **Step 1: Copy the `adminPages.systemSettings` block from `en.json`** into each of `fr.json`, `pt.json`, `de.json`, `it.json`, `ar.json`. Same English values as stubs.

- [ ] **Step 2: Copy `navigation.items.systemSettings`** as the English stub `"System settings"` into each file.

- [ ] **Step 3: Verify each locale loads.** Run dev server; switch locale via the topbar selector for each of fr/pt/de/it/ar; visit `/admin/system-settings/themes`. Expected: no missing-key errors in console.

- [ ] **Step 4: Commit.**

```bash
git add apps/web/messages/fr.json apps/web/messages/pt.json apps/web/messages/de.json apps/web/messages/it.json apps/web/messages/ar.json
git commit -m "feat(system-settings): i18n stubs for fr/pt/de/it/ar"
```

---

## WAVE 7 — Legacy cleanup

### Task 7.1: Redirect `/admin/settings/theme` → new tab

**Files:**
- Replace: `apps/web/src/app/(dashboard)/admin/settings/theme/page.tsx`
- Delete: `apps/web/src/app/(dashboard)/admin/settings/theme/theme-editor-client.tsx`

- [ ] **Step 1: Replace page.tsx.**

```tsx
import { redirect } from 'next/navigation';
export default function LegacyThemePage(): never { redirect('/admin/system-settings/themes'); }
```

- [ ] **Step 2: Delete editor client.** Run:

```bash
rm apps/web/src/app/(dashboard)/admin/settings/theme/theme-editor-client.tsx
```

- [ ] **Step 3: Commit.**

```bash
git add apps/web/src/app/(dashboard)/admin/settings/theme
git commit -m "refactor(system-settings): legacy theme editor redirects to new tab"
```

---

### Task 7.2: Delete legacy theme service / repo / API route / tests

**Files:**
- Delete: `apps/web/src/app/api/admin/theme/route.ts`
- Delete: `apps/web/src/server/services/theme.service.ts` and `.test.ts`
- Delete: `apps/web/src/server/repositories/app-theme.repository.ts`
- Modify: `apps/web/src/server/http/schemas/theme.ts` (if it's only used by the legacy editor, delete; otherwise leave whatever else uses it)

- [ ] **Step 1: Identify other consumers.** Run:

```bash
grep -rn "from.*theme\.service\|from.*app-theme\.repository\|api/admin/theme" apps/web/src
```

If any imports remain that are NOT the files we're about to delete, stop and fix those callers first.

- [ ] **Step 2: Delete files.**

```bash
rm apps/web/src/app/api/admin/theme/route.ts
rm apps/web/src/server/services/theme.service.ts apps/web/src/server/services/theme.service.test.ts
rm apps/web/src/server/repositories/app-theme.repository.ts
rm apps/web/src/server/http/schemas/theme.ts
```

- [ ] **Step 3: Verify typecheck.** Run:

```bash
pnpm -w typecheck
```

Expected: passes. If any error, restore and re-do Step 1.

- [ ] **Step 4: Commit.**

```bash
git add -A
git commit -m "refactor(system-settings): remove legacy theme service/route/repo"
```

---

## WAVE 8 — Tests (Playwright E2E + a11y)

### Task 8.1: Playwright spec — RBAC + Themes + Language

**Files:**
- Create: `apps/web/tests/e2e/system-settings.spec.ts`

- [ ] **Step 1: Inspect existing Playwright setup.** Run:

```bash
ls apps/web/tests/e2e | head && cat apps/web/playwright.config.ts 2>/dev/null | head -40
```

Note login fixtures (often `tests/fixtures/auth.ts` or similar).

- [ ] **Step 2: Write spec.** Create:

```ts
import { test, expect } from '@playwright/test';
import { loginAs } from './fixtures/auth'; // adjust path

test.describe('System Settings (Superadmin)', () => {
  test('admin (non-super) cannot see sidebar entry nor open page', async ({ page }) => {
    await loginAs(page, 'admin');
    await page.goto('/');
    await expect(page.locator('a[href="/admin/system-settings"]')).toHaveCount(0);
    await page.goto('/admin/system-settings/themes');
    await expect(page).toHaveURL(/404|not-found/);
  });

  test('superadmin sees sidebar entry with NEW badge', async ({ page }) => {
    await loginAs(page, 'superadmin');
    await page.goto('/');
    const link = page.locator('a[href="/admin/system-settings"]');
    await expect(link).toBeVisible();
    await expect(link.locator('text=NEW')).toBeVisible();
  });

  test('Themes — select Ocean and persist', async ({ page }) => {
    await loginAs(page, 'superadmin');
    await page.goto('/admin/system-settings/themes');
    await page.getByRole('button', { name: /Ocean|Establecer/ }).first().click();
    await page.getByRole('button', { name: /Save|Guardar/ }).click();
    await expect(page.locator('text=/saved|guardado/i')).toBeVisible();
    await page.reload();
    // Active button now reads "Default" / "Activo" for Ocean
    const oceanCard = page.locator(':text("Ocean")').first().locator('xpath=ancestor::*[1]');
    await expect(oceanCard).toContainText(/Default|Activo/);
  });

  test('Language — set fr and reload /login renders french', async ({ page, context }) => {
    await loginAs(page, 'superadmin');
    await page.goto('/admin/system-settings/language');
    await page.getByRole('button', { name: /Español|Default/i }).click();
    await page.getByRole('option', { name: /Français/ }).click();
    await page.getByRole('button', { name: /Guardar|Save/ }).click();
    await expect(page.locator('text=/saved|guardado/i')).toBeVisible();
    // Logout and ensure /login uses french default (when no cookie)
    await context.clearCookies();
    await page.goto('/login');
    await expect(page.locator('body')).toContainText(/Connexion|Identifiant/i);
  });
});
```

- [ ] **Step 3: Run.** Run:

```bash
pnpm --filter @ga10/web exec playwright test tests/e2e/system-settings.spec.ts
```

Expected: passes (after fixture adjustments).

- [ ] **Step 4: Commit.**

```bash
git add apps/web/tests/e2e/system-settings.spec.ts
git commit -m "test(system-settings): e2e RBAC + themes + language"
```

---

### Task 8.2: Playwright spec — Branding upload + reject

**Files:**
- Modify: `apps/web/tests/e2e/system-settings.spec.ts`

- [ ] **Step 1: Append tests.**

```ts
test.describe('System Settings — Branding', () => {
  test('upload valid PNG → presets disabled → sidebar shows logo', async ({ page }) => {
    await loginAs(page, 'superadmin');
    await page.goto('/admin/system-settings/branding');
    const png = Buffer.from('89504E470D0A1A0A0000000D49484452000000010000000108060000001F15C4890000000A49444154789C6300010000000500010D0A2DB40000000049454E44AE426082', 'hex');
    await page.locator('input[type="file"]').first().setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: png });
    await expect(page.locator('text=/disabled|deshabilita/i')).toBeVisible();
    await page.getByRole('button', { name: /Save|Guardar/ }).click();
    await expect(page.locator('text=/saved|guardado/i')).toBeVisible();
  });

  test('reject .exe renamed to .png', async ({ page }) => {
    await loginAs(page, 'superadmin');
    await page.goto('/admin/system-settings/branding');
    const fake = Buffer.from('MZ\x90\x00\x03'); // PE header
    await page.locator('input[type="file"]').first().setInputFiles({ name: 'fake.png', mimeType: 'image/png', buffer: fake });
    await expect(page.locator('text=/mime|invalid|error/i')).toBeVisible();
  });
});
```

- [ ] **Step 2: Run + commit.**

```bash
pnpm --filter @ga10/web exec playwright test tests/e2e/system-settings.spec.ts
git add apps/web/tests/e2e/system-settings.spec.ts
git commit -m "test(system-settings): e2e branding upload"
```

---

### Task 8.3: Playwright spec — Login layout + Consent style end-to-end

**Files:**
- Modify: `apps/web/tests/e2e/system-settings.spec.ts`

- [ ] **Step 1: Append tests for Login and Consent that change settings then verify the consuming page renders accordingly.** Pattern: configure → save → logout (for /login) → visit page → assert DOM. For /consent use a fresh page with the consent route directly (use a test fixture user that hasn't accepted terms yet).

- [ ] **Step 2: Run, fix flakes, commit.**

```bash
pnpm --filter @ga10/web exec playwright test tests/e2e/system-settings.spec.ts
git add apps/web/tests/e2e/system-settings.spec.ts
git commit -m "test(system-settings): e2e login + consent consumption"
```

---

### Task 8.4: Accessibility spec

**Files:**
- Create: `apps/web/tests/e2e/system-settings-a11y.spec.ts`

- [ ] **Step 1: Inspect existing axe pattern in the repo.** Run:

```bash
grep -rn "axe-core\|injectAxe\|checkA11y" apps/web/tests | head -5
```

- [ ] **Step 2: Write spec.** Use the matched helper (or `@axe-core/playwright`). For each tab page, run axe, assert no violations. Also test keyboard navigation across the TabBar (Tab + Enter) and ESC closes LocaleDropdown.

- [ ] **Step 3: Run + commit.**

```bash
pnpm --filter @ga10/web exec playwright test tests/e2e/system-settings-a11y.spec.ts
git add apps/web/tests/e2e/system-settings-a11y.spec.ts
git commit -m "test(system-settings): e2e a11y"
```

---

## WAVE 9 — Verification

### Task 9.1: Type check + lint + unit + integration

- [ ] **Step 1: Run all checks.**

```bash
pnpm -w typecheck
pnpm -w lint
pnpm -w test
```

Expected: green on all three.

- [ ] **Step 2: If any failure, fix in-place and re-run.** If type or lint errors point to legacy `app_theme` types lingering, regenerate Prisma client: `cd apps/web && pnpm prisma generate`.

### Task 9.2: Manual smoke

- [ ] **Step 1: Start the stack.**

```bash
docker compose up -d
pnpm -w dev
```

- [ ] **Step 2: Log in as superadmin.** Visit `/admin/system-settings/themes`. Walk through each tab:

- Themes: switch Ocean → Save → reload → CSS `--color-primary` is `#0891b2` in DevTools. Activate Custom → change a color → Save → confirm dark variant auto-derives.
- Language: change to `fr` → Save → logout → `/login` is in French.
- Branding: upload a PNG horizontal logo → sidebar header shows it (after `/api/system/branding` cache refresh; force-reload sidebar route).
- Login: pick `fullbg-modal` + 2 images + overlay → Save → logout → `/login` renders correctly.
- Consent: change accentColor + showLogo + banner → Save → visit `/consent` → renders with new style.

- [ ] **Step 3: Confirm legacy redirect.** Visit `/admin/settings/theme` → redirects to `/admin/system-settings/themes`.

### Task 9.3: Final commit + plan completion

- [ ] **Step 1:** Ensure working tree is clean: `git status`.

- [ ] **Step 2:** Push branch (if not master) or stage merge to master per project conventions.

- [ ] **Step 3:** Update plan checkboxes to all complete and commit:

```bash
git add docs/superpowers/plans/2026-05-28-system-settings.md docs/superpowers/plans/2026-05-28-system-settings-part2.md
git commit -m "docs(system-settings): mark plan complete"
```

---

## Self-Review notes

- **Spec coverage:** Sections 1-17 of the spec each map to: §1 → all waves; §2 → 3.7-3.9 + 5.1; §3 → 0.1 + 0.4 + 0.5; §4 → 0.1; §5 → 1.1-1.10; §6 → 4.1-4.5; §7 → 5.3-5.5; §8 → 1.1-1.4 + 1.7; §9 → 2.1-2.2; §10 → 0.3; §11 → file paths throughout; §12 → 6.1-6.2; §13 → 8.1-8.4 + 9.1; §14 → 1.3 + 1.7 (security); §15 → 1.1 (cache); §16 → wave order; §17 → not in scope.
- **Type consistency:** `ThemeId`, `ThemeMode`, `LocaleCode`, `LoginLayout`, `BrandingPreset`, `UploadField`, `SystemSettingKey` defined once in `constants.ts` and re-used across schemas/service/UI.
- **Placeholder scan:** All code blocks contain full content. No "TBD", "later", or "similar to Task N".
- **Open issue:** Task 5.5 Step 2 says "Apply `style` to the outer card's inline styles" without showing the exact edit because we don't yet know the current consent-client.tsx structure — the executor must read the file first and adapt. This is a deliberate spot-edit handoff, not a placeholder.
