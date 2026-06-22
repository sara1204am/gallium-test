// Global date/time formatting config (app-wide system setting, not per-user).
//
// `datetime.ts` formats from NUMERIC parts only, so the one thing it needs at
// call time is this config: the date order, the clock, and the timezone. It is
// a single app-global value (D9), set HIGH in the tree on both server (the root
// layout) and client (`Providers`) from the SAME injected value, so SSR and the
// first client render read identical config → no hydration mismatch.
//
// Defaults reproduce the previous behavior (long / 24h / UTC), so an unset
// setting changes nothing.

export type DateFormat = 'dmy' | 'mdy' | 'iso' | 'long';
export type TimeFormat = '24h' | '12h';

export interface DateTimeConfig {
  dateFormat: DateFormat;
  timeFormat: TimeFormat;
  timeZone: string;
}

const DEFAULT_CONFIG: DateTimeConfig = {
  dateFormat: 'long',
  timeFormat: '24h',
  timeZone: 'UTC',
};

let current: DateTimeConfig = { ...DEFAULT_CONFIG };

/** Set the app-wide config. Called during render from the injected setting. */
export function setDateTimeConfig(config: Partial<DateTimeConfig> | null | undefined): void {
  if (!config) return;
  current = {
    dateFormat: config.dateFormat ?? DEFAULT_CONFIG.dateFormat,
    timeFormat: config.timeFormat ?? DEFAULT_CONFIG.timeFormat,
    timeZone: config.timeZone ?? DEFAULT_CONFIG.timeZone,
  };
}

/** Read the current config (defaults if never set). */
export function getDateTimeConfig(): DateTimeConfig {
  return current;
}
