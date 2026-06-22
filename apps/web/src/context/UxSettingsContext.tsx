'use client';

import { createContext, useContext } from 'react';

/**
 * App-wide UX runtime settings (from `system_setting`, injected at the root via
 * `Providers`). These are DEFAULTS — a component that passes its own value (e.g.
 * a `<DataBrowser pageSizes={...}>` or a per-user saved preference) prevails.
 */
export interface UxSettings {
  /** When true, avatar components skip external image URLs (e.g. gravatar). */
  disableExternalAvatars: boolean;
  /** Default rows-per-page for lists that don't set their own. */
  pageSizeDefault: number;
  /** Largest selectable page size. */
  pageSizeMax: number;
}

const DEFAULTS: UxSettings = {
  disableExternalAvatars: false,
  pageSizeDefault: 25,
  pageSizeMax: 100,
};

const UxSettingsContext = createContext<UxSettings>(DEFAULTS);

export function UxSettingsProvider({
  value,
  children,
}: {
  value: UxSettings;
  children: React.ReactNode;
}) {
  return <UxSettingsContext.Provider value={value}>{children}</UxSettingsContext.Provider>;
}

/** Read the app-wide UX settings. Falls back to code defaults outside a provider. */
export function useUxSettings(): UxSettings {
  return useContext(UxSettingsContext);
}
