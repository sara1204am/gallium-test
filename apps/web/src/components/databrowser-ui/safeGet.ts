// safeGet — defensive cell accessor used by every DataBrowser/Library cell
// renderer. Mirrors the prototype helper (databrowser-ui/safeGet, FN7/M6):
// null / undefined / empty-string collapse to a fallback (default em-dash).

export const EM_DASH = '—';

export function safeGet<T = unknown>(
  row: Record<string, unknown> | null | undefined,
  key: string,
  fallback: T | string = EM_DASH,
): T | string {
  const value = row == null ? undefined : row[key];
  if (value == null || value === '') return fallback;
  return value as T;
}
