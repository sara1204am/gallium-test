/**
 * Theme system — single source of truth.
 *
 * Defines the 4 base themes × 2 modes (light/dark) with their full colour
 * palettes. Also exports `applyTheme` and `readStoredTheme` helpers used by
 * ThemeSelector (topbar) and AppearanceClient (settings page).
 *
 * Storage layout
 *   localStorage['ga10-theme']  = ThemeId   ('default' | 'ocean' | 'forest' | 'sunset')
 *   localStorage['ga10-mode']   = ThemeMode  ('light' | 'dark')
 *
 * HTML attributes
 *   data-theme="ocean"    — base palette override (absent = default)
 *   data-mode="dark"      — dark mode override (absent = light)
 *
 * Legacy: 'midnight' stored in ga10-theme is silently migrated to
 *   { id: 'default', mode: 'dark' }.
 */

export type ThemeMode = 'light' | 'dark';

export interface ThemeColors {
  primary: string;
  primaryFg: string;
  bg: string;
  fg: string;
  surface: string;
  border: string;
  muted: string;
}

export interface Theme {
  id: string;
  label: string;
  light: ThemeColors;
  dark: ThemeColors;
}

export const THEMES = [
  {
    id: 'default',
    label: 'Default',
    light: {
      primary: '#2563eb',
      primaryFg: '#ffffff',
      bg: '#ffffff',
      fg: '#111827',
      surface: '#f9fafb',
      border: '#e5e7eb',
      muted: '#6b7280',
    },
    dark: {
      primary: '#818cf8',
      primaryFg: '#0f172a',
      bg: '#0f172a',
      fg: '#e2e8f0',
      surface: '#1e293b',
      border: '#334155',
      muted: '#94a3b8',
    },
  },
  {
    id: 'ocean',
    label: 'Ocean',
    light: {
      primary: '#0891b2',
      primaryFg: '#ffffff',
      bg: '#ffffff',
      fg: '#111827',
      surface: '#ecf8fb',
      border: '#e5e7eb',
      muted: '#6b7280',
    },
    dark: {
      primary: '#22d3ee',
      primaryFg: '#0c1a20',
      bg: '#0c1a20',
      fg: '#e0f7fa',
      surface: '#112130',
      border: '#1e3a4a',
      muted: '#67b9cc',
    },
  },
  {
    id: 'forest',
    label: 'Forest',
    light: {
      primary: '#059669',
      primaryFg: '#ffffff',
      bg: '#ffffff',
      fg: '#111827',
      surface: '#ecfdf5',
      border: '#e5e7eb',
      muted: '#6b7280',
    },
    dark: {
      primary: '#34d399',
      primaryFg: '#0a1a12',
      bg: '#0a1a12',
      fg: '#d1fae5',
      surface: '#12221a',
      border: '#1a3828',
      muted: '#6cb892',
    },
  },
  {
    id: 'sunset',
    label: 'Sunset',
    light: {
      primary: '#ea580c',
      primaryFg: '#ffffff',
      bg: '#ffffff',
      fg: '#111827',
      surface: '#fff7ed',
      border: '#e5e7eb',
      muted: '#6b7280',
    },
    dark: {
      primary: '#fb923c',
      primaryFg: '#1a0e08',
      bg: '#1a0e08',
      fg: '#fed7aa',
      surface: '#241408',
      border: '#3d2010',
      muted: '#b5754a',
    },
  },
] as const satisfies readonly Theme[];

export type ThemeId = (typeof THEMES)[number]['id'];

const VALID_IDS = THEMES.map((t) => t.id) as string[];
const VALID_MODES: string[] = ['light', 'dark'];

/** Reads the stored theme from localStorage, migrating legacy 'midnight'. */
export function readStoredTheme(): { id: ThemeId; mode: ThemeMode } {
  try {
    let id: string = localStorage.getItem('ga10-theme') ?? 'default';
    let mode: string = localStorage.getItem('ga10-mode') ?? 'light';

    // Migrate legacy 'midnight' → default + dark
    if (id === 'midnight') {
      id = 'default';
      mode = 'dark';
      try {
        localStorage.setItem('ga10-theme', 'default');
        localStorage.setItem('ga10-mode', 'dark');
      } catch { /* storage may be unavailable */ }
    }

    if (!VALID_IDS.includes(id)) id = 'default';
    if (!VALID_MODES.includes(mode)) mode = 'light';

    return { id: id as ThemeId, mode: mode as ThemeMode };
  } catch {
    return { id: 'default', mode: 'light' };
  }
}

/** Applies a theme+mode to the document and persists to localStorage. */
export function applyTheme(id: ThemeId, mode: ThemeMode): void {
  try {
    localStorage.setItem('ga10-theme', id);
    localStorage.setItem('ga10-mode', mode);
  } catch { /* storage may be unavailable */ }

  if (id === 'default') {
    document.documentElement.removeAttribute('data-theme');
  } else {
    document.documentElement.setAttribute('data-theme', id);
  }

  if (mode === 'dark') {
    document.documentElement.setAttribute('data-mode', 'dark');
  } else {
    document.documentElement.removeAttribute('data-mode');
  }
}

/** Returns the full colour palette for a theme+mode combo. */
export function getThemeColors(id: ThemeId, mode: ThemeMode): ThemeColors {
  const theme = THEMES.find((t) => t.id === id) ?? THEMES[0];
  return theme[mode];
}
