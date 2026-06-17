// Display-only version formatting for report templates. The stored version is an
// integer string ("1", "2", …); the UI presents it as "1.0", "2.0" for a familiar
// semantic look. Legacy values that already contain a dot are shown unchanged.
export function formatTemplateVersion(version: string): string {
  const v = (version ?? '').trim();
  return /^\d+$/.test(v) ? `${v}.0` : v;
}
