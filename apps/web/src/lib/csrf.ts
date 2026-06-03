/**
 * Reads the CSRF token from the double-submit cookie (`zn45_csrf`) so it can be
 * echoed in the `X-CSRF-Token` header on mutating requests. Shared across the
 * anonymizer, retention and import admin modules (spec §2.5).
 */
export function readCsrf(): string {
  if (typeof document === 'undefined') return '';
  for (const part of document.cookie.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === 'zn45_csrf') return decodeURIComponent(rest.join('='));
  }
  return '';
}
