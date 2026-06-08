// REQ-8: field piping. Resolves `{{field.key}}` interpolation in labels, help
// text, and section intros against the live form values. Missing values render
// as an empty string — never `undefined` — per the acceptance criteria.
//
// Whitespace inside the braces is tolerated (`{{ field.name }}`). Nested or
// dotted lookups beyond the top-level field name are NOT supported by design;
// the form schema is flat and adding nested traversal would tempt people to
// reach into AI-block internals.

const PIPING_RE = /\{\{\s*field\.([a-zA-Z_][a-zA-Z0-9_-]*)\s*\}\}/g;

export function resolvePiping(
  text: string | null | undefined,
  values: Record<string, unknown>,
): string {
  if (!text) return '';
  return text.replace(PIPING_RE, (_, key: string) => {
    const v = values[key];
    if (v == null || v === '') return '';
    if (Array.isArray(v)) return v.map(String).join(', ');
    if (typeof v === 'object') {
      const obj = v as Record<string, unknown>;
      if (typeof obj.label === 'string') return obj.label;
      if (typeof obj.code === 'string') return obj.code;
      return JSON.stringify(v);
    }
    return String(v);
  });
}

export function hasPiping(text: string | null | undefined): boolean {
  if (!text) return false;
  PIPING_RE.lastIndex = 0;
  return PIPING_RE.test(text);
}
