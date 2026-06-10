// PortalThemeProvider — owns the portal colour mode.
//
// The portal token layer (portal.css) activates dark via the attribute
// `.portal-root[data-portal-mode="dark"]`. This provider resolves the user
// preference ('light' | 'dark' | 'system') to a concrete mode and exposes both
// to <PortalRoot>, which writes `data-portal-mode` on the `.portal-root` div.
//
// Persistence: localStorage key `ga10-portal-mode`. An optional server-provided
// `initialPreference` (e.g. read from a cookie in the layout) seeds the first
// render and is overridable by the stored client value once hydrated.
//
// FOUC avoidance: the (portal) layout should inline `PORTAL_MODE_INIT` as a
// blocking <script> so the resolved mode is known before paint — mirroring the
// root layout's THEME_INIT.
'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

export type PortalModePreference = 'light' | 'dark' | 'system';
export type PortalResolvedMode = 'light' | 'dark';

export const PORTAL_MODE_STORAGE_KEY = 'ga10-portal-mode';

interface PortalThemeValue {
  /** The user's stored preference (may be 'system'). */
  preference: PortalModePreference;
  /** The concrete light/dark applied after resolving 'system'. */
  mode: PortalResolvedMode;
  setPreference: (pref: PortalModePreference) => void;
  /** Convenience cycle: light → dark → system → light. */
  toggle: () => void;
}

const PortalThemeCtx = createContext<PortalThemeValue | null>(null);

/** Access the portal theme. Must be used under <PortalThemeProvider>. */
export function usePortalTheme(): PortalThemeValue {
  const ctx = useContext(PortalThemeCtx);
  if (!ctx) throw new Error('usePortalTheme must be used within a <PortalThemeProvider>');
  return ctx;
}

function prefersDark(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function resolve(pref: PortalModePreference): PortalResolvedMode {
  if (pref === 'system') return prefersDark() ? 'dark' : 'light';
  return pref;
}

function isPreference(v: unknown): v is PortalModePreference {
  return v === 'light' || v === 'dark' || v === 'system';
}

export interface PortalThemeProviderProps {
  children: React.ReactNode;
  /** Server-seeded preference (e.g. from a cookie). Defaults to 'system'. */
  initialPreference?: PortalModePreference;
}

export function PortalThemeProvider({
  children,
  initialPreference = 'system',
}: PortalThemeProviderProps) {
  const [preference, setPreferenceState] = useState<PortalModePreference>(initialPreference);
  const [mode, setMode] = useState<PortalResolvedMode>(() => resolve(initialPreference));

  // Hydrate from localStorage (the client value wins over the server seed).
  useEffect(() => {
    try {
      const stored = localStorage.getItem(PORTAL_MODE_STORAGE_KEY);
      if (isPreference(stored) && stored !== preference) {
        setPreferenceState(stored);
      }
    } catch {
      /* storage may be unavailable */
    }
    // Run once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Recompute the resolved mode whenever preference changes, and (when
  // 'system') react to OS-level scheme changes live.
  useEffect(() => {
    setMode(resolve(preference));
    if (preference !== 'system' || typeof window === 'undefined') return;
    const mql = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setMode(mql.matches ? 'dark' : 'light');
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [preference]);

  const setPreference = useCallback((pref: PortalModePreference) => {
    setPreferenceState(pref);
    try {
      localStorage.setItem(PORTAL_MODE_STORAGE_KEY, pref);
    } catch {
      /* storage may be unavailable */
    }
  }, []);

  const toggle = useCallback(() => {
    setPreference(
      preference === 'light' ? 'dark' : preference === 'dark' ? 'system' : 'light',
    );
  }, [preference, setPreference]);

  const value = useMemo<PortalThemeValue>(
    () => ({ preference, mode, setPreference, toggle }),
    [preference, mode, setPreference, toggle],
  );

  return <PortalThemeCtx.Provider value={value}>{children}</PortalThemeCtx.Provider>;
}

// Blocking inline script for the (portal) layout — resolves the portal mode
// from localStorage (falling back to the OS scheme) and stamps
// `data-portal-mode` on the first `.portal-root` element before paint. Kept as
// a hardcoded constant string (no user input) so it is safe to inline.
export const PORTAL_MODE_INIT = `(function(){
  try {
    var p = localStorage.getItem('${PORTAL_MODE_STORAGE_KEY}') || 'system';
    if (p !== 'light' && p !== 'dark' && p !== 'system') p = 'system';
    var m = p;
    if (p === 'system') {
      m = (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
    }
    var el = document.querySelector('.portal-root');
    if (el) el.setAttribute('data-portal-mode', m);
  } catch(e) {}
})();`;
