/**
 * Theme system — single source of truth.
 *
 * Defines the 4 base themes + 1 custom theme × 2 modes (light/dark) with
 * their full colour palettes. Also exports `applyTheme` and `readStoredTheme`
 * helpers used by ThemeSelector (topbar) and AppearanceClient (settings page).
 *
 * Storage layout
 *   localStorage['ga10-theme']        = ThemeId   ('default' | 'ocean' | 'forest' | 'sunset' | 'custom')
 *   localStorage['ga10-mode']         = ThemeMode  ('light' | 'dark')
 *   localStorage['ga10-theme-custom'] = JSON { light: ThemeColors; dark: ThemeColors }
 *
 * HTML attributes
 *   data-theme="ocean"    — base palette override (absent = default or custom)
 *   data-mode="dark"      — dark mode override (absent = light)
 *
 * For the custom theme, CSS vars are written directly to :root instead of
 * using data-theme, so static CSS rules don't compete.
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
  {
    // Placeholder colours — actual values come from /api/system/theme at runtime.
    id: 'custom',
    label: 'Custom',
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
] as const satisfies readonly Theme[];

export type ThemeId = (typeof THEMES)[number]['id'];

const VALID_IDS = THEMES.map((t) => t.id) as string[];
const VALID_MODES: string[] = ['light', 'dark'];

/** CSS variable names written when the custom theme is active. */
const CUSTOM_CSS_VARS = [
  '--color-primary',
  '--color-primary-fg',
  '--color-bg',
  '--color-fg',
  '--color-surface',
  '--color-border',
  '--color-muted',
] as const;

/** Reads custom colours stored in localStorage, returns null if absent or unparseable. */
export function readStoredCustomColors(): { light: ThemeColors; dark: ThemeColors } | null {
  try {
    const raw = localStorage.getItem('ga10-theme-custom');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { light: ThemeColors; dark: ThemeColors };
    if (!parsed?.light?.primary || !parsed?.dark?.primary) return null;
    return parsed;
  } catch {
    return null;
  }
}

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

/** Removes any custom CSS vars previously written to :root (used when switching away from Custom). */
function clearCustomCssVars(): void {
  for (const v of CUSTOM_CSS_VARS) {
    document.documentElement.style.removeProperty(v);
  }
}

/**
 * Applies a theme+mode to the document and persists to localStorage.
 *
 * For built-in themes, sets data-theme / data-mode attributes (existing behaviour).
 * For the 'custom' theme, writes CSS vars directly to :root and omits data-theme.
 */
export function applyTheme(
  id: ThemeId,
  mode: ThemeMode,
  customColors?: { light: ThemeColors; dark: ThemeColors },
): void {
  try {
    localStorage.setItem('ga10-theme', id);
    localStorage.setItem('ga10-mode', mode);
  } catch { /* storage may be unavailable */ }

  if (id === 'custom') {
    // Resolve which colours to use.
    let colors: ThemeColors | null = null;
    if (customColors) {
      colors = mode === 'dark' ? customColors.dark : customColors.light;
      // Persist for next bootstrap (before fetch returns).
      try {
        localStorage.setItem('ga10-theme-custom', JSON.stringify(customColors));
      } catch { /* storage may be unavailable */ }
    } else {
      // Bootstrap path: no caller-supplied colours — try localStorage.
      const stored = readStoredCustomColors();
      if (stored) {
        colors = mode === 'dark' ? stored.dark : stored.light;
      }
    }

    if (!colors) {
      // No custom colours available — fall back to the default built-in theme.
      clearCustomCssVars();
      document.documentElement.removeAttribute('data-theme');
      if (mode === 'dark') {
        document.documentElement.setAttribute('data-mode', 'dark');
      } else {
        document.documentElement.removeAttribute('data-mode');
      }
      return;
    }

    // Write CSS vars directly; remove data-theme so static CSS rules don't compete.
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.style.setProperty('--color-primary', colors.primary);
    document.documentElement.style.setProperty('--color-primary-fg', colors.primaryFg);
    document.documentElement.style.setProperty('--color-bg', colors.bg);
    document.documentElement.style.setProperty('--color-fg', colors.fg);
    document.documentElement.style.setProperty('--color-surface', colors.surface);
    document.documentElement.style.setProperty('--color-border', colors.border);
    document.documentElement.style.setProperty('--color-muted', colors.muted);

    if (mode === 'dark') {
      document.documentElement.setAttribute('data-mode', 'dark');
    } else {
      document.documentElement.removeAttribute('data-mode');
    }
    return;
  }

  // Built-in theme: clear any custom inline vars first, then set data-attributes.
  clearCustomCssVars();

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
