// Deterministic tag colour heuristic (T3). Mirrors the prototype's
// getTagColor: hash the tag to one of eight {bg,fg} pairs so the same label
// always renders the same colour across the app.
const TAG_COLORS: { bg: string; fg: string }[] = [
  { bg: '#eff4ff', fg: '#2563eb' },
  { bg: '#fce7f3', fg: '#be185d' },
  { bg: '#dcfce7', fg: '#15803d' },
  { bg: '#fef3c7', fg: '#b45309' },
  { bg: '#ede9fe', fg: '#6d28d9' },
  { bg: '#e0f2fe', fg: '#0369a1' },
  { bg: '#ffedd5', fg: '#c2410c' },
  { bg: '#f1f5f9', fg: '#475569' },
];

export function getTagColor(tag: string): { bg: string; fg: string } {
  let h = 0;
  const s = (tag || '').toLowerCase();
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  // biome-ignore lint/style/noNonNullAssertion: index is always in range (modulo length)
  return TAG_COLORS[h % TAG_COLORS.length]!;
}
