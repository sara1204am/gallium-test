// Text normalization for offline confirmation-by-name (ADD-05). Both the
// expected value and the typed value pass through this before comparison, so a
// match is tolerant of case, surrounding/collapsed whitespace, and diacritics
// (es / Aymara / Quechua). Unicode NFD splits accents into combining marks
// (U+0300-U+036F), which we then strip.
const COMBINING_MARKS = /[̀-ͯ]/g;

export function normalize(s: string): string {
  return s
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
    .normalize('NFD')
    .replace(COMBINING_MARKS, '');
}

/** True when `typed` matches `expected` under normalization (both non-empty). */
export function namesMatch(typed: string, expected: string): boolean {
  const e = normalize(expected);
  if (!e) return false;
  return normalize(typed) === e;
}
