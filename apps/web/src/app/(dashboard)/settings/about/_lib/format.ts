// Pure, dependency-free formatting helpers for the About page so they stay
// unit-testable in isolation (no server/client module graph pulled in).

/**
 * Format an ISO build-date string for display. Returns an em dash for an empty
 * or unparseable value; otherwise a locale-aware medium date.
 */
export function formatBuildDate(buildDate: string): string {
  if (!buildDate) return '—';
  const parsed = new Date(buildDate);
  if (Number.isNaN(parsed.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(parsed);
}
