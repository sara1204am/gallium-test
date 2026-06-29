// @vitest-environment jsdom
//
// Theme system — applyTheme / readStoredTheme / palette helpers against a real
// jsdom `document` + `localStorage`. Resets both between tests.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  type ThemeColors,
  applyTheme,
  getThemeColors,
  readStoredCustomColors,
  readStoredTheme,
} from './theme';

const root = (): HTMLElement => document.documentElement;

function customColors(): { light: ThemeColors; dark: ThemeColors } {
  const light: ThemeColors = {
    primary: '#aabbcc',
    primaryFg: '#ffffff',
    bg: '#fefefe',
    fg: '#101010',
    surface: '#f0f0f0',
    border: '#dddddd',
    muted: '#888888',
  };
  const dark: ThemeColors = { ...light, primary: '#112233', bg: '#000000' };
  return { light, dark };
}

beforeEach(() => {
  localStorage.clear();
  root().removeAttribute('data-theme');
  root().removeAttribute('data-mode');
  root().removeAttribute('style');
});
afterEach(() => {
  localStorage.clear();
});

describe('readStoredTheme', () => {
  it('defaults to default/light when nothing is stored', () => {
    expect(readStoredTheme()).toEqual({ id: 'default', mode: 'light' });
  });

  it('reads a stored valid theme + mode', () => {
    localStorage.setItem('ga10-theme', 'ocean');
    localStorage.setItem('ga10-mode', 'dark');
    expect(readStoredTheme()).toEqual({ id: 'ocean', mode: 'dark' });
  });

  it('migrates legacy "midnight" to default + dark and persists it', () => {
    localStorage.setItem('ga10-theme', 'midnight');
    expect(readStoredTheme()).toEqual({ id: 'default', mode: 'dark' });
    expect(localStorage.getItem('ga10-theme')).toBe('default');
    expect(localStorage.getItem('ga10-mode')).toBe('dark');
  });

  it('falls back to defaults for unknown id/mode values', () => {
    localStorage.setItem('ga10-theme', 'bogus');
    localStorage.setItem('ga10-mode', 'sideways');
    expect(readStoredTheme()).toEqual({ id: 'default', mode: 'light' });
  });
});

describe('readStoredCustomColors', () => {
  it('returns null when absent', () => {
    expect(readStoredCustomColors()).toBeNull();
  });

  it('returns null for unparseable JSON', () => {
    localStorage.setItem('ga10-theme-custom', '{not json');
    expect(readStoredCustomColors()).toBeNull();
  });

  it('returns null when light/dark primary is missing', () => {
    localStorage.setItem('ga10-theme-custom', JSON.stringify({ light: {}, dark: {} }));
    expect(readStoredCustomColors()).toBeNull();
  });

  it('returns parsed colours when valid', () => {
    const c = customColors();
    localStorage.setItem('ga10-theme-custom', JSON.stringify(c));
    expect(readStoredCustomColors()).toEqual(c);
  });
});

describe('applyTheme — built-in themes', () => {
  it('default + light clears both data-attributes', () => {
    applyTheme('ocean', 'dark'); // dirty first
    applyTheme('default', 'light');
    expect(root().hasAttribute('data-theme')).toBe(false);
    expect(root().hasAttribute('data-mode')).toBe(false);
    expect(localStorage.getItem('ga10-theme')).toBe('default');
    expect(localStorage.getItem('ga10-mode')).toBe('light');
  });

  it('non-default theme sets data-theme; dark sets data-mode', () => {
    applyTheme('forest', 'dark');
    expect(root().getAttribute('data-theme')).toBe('forest');
    expect(root().getAttribute('data-mode')).toBe('dark');
  });

  it('clears stale custom CSS vars when switching to a built-in theme', () => {
    applyTheme('custom', 'light', customColors());
    expect(root().style.getPropertyValue('--color-primary')).toBe('#aabbcc');
    applyTheme('default', 'light');
    expect(root().style.getPropertyValue('--color-primary')).toBe('');
  });
});

describe('applyTheme — custom theme', () => {
  it('writes CSS vars from caller colours and persists them', () => {
    applyTheme('custom', 'light', customColors());
    expect(root().getAttribute('data-theme')).toBeNull();
    expect(root().style.getPropertyValue('--color-primary')).toBe('#aabbcc');
    expect(root().style.getPropertyValue('--color-bg')).toBe('#fefefe');
    expect(readStoredCustomColors()).not.toBeNull();
  });

  it('uses the dark palette + sets data-mode when mode is dark', () => {
    applyTheme('custom', 'dark', customColors());
    expect(root().style.getPropertyValue('--color-primary')).toBe('#112233');
    expect(root().getAttribute('data-mode')).toBe('dark');
  });

  it('bootstrap path reads colours from localStorage when none are passed', () => {
    localStorage.setItem('ga10-theme-custom', JSON.stringify(customColors()));
    applyTheme('custom', 'light');
    expect(root().style.getPropertyValue('--color-primary')).toBe('#aabbcc');
  });

  it('falls back to the default built-in when no custom colours exist', () => {
    applyTheme('custom', 'dark');
    expect(root().hasAttribute('data-theme')).toBe(false);
    expect(root().getAttribute('data-mode')).toBe('dark');
    expect(root().style.getPropertyValue('--color-primary')).toBe('');
  });
});

describe('getThemeColors', () => {
  it('returns the light/dark palette for a known theme', () => {
    expect(getThemeColors('ocean', 'light').primary).toBe('#0891b2');
    expect(getThemeColors('ocean', 'dark').primary).toBe('#22d3ee');
  });

  it('falls back to the default theme for an unknown id', () => {
    expect(getThemeColors('nope' as never, 'light')).toEqual(getThemeColors('default', 'light'));
  });
});
