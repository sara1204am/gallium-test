/**
 * Compute the diff between two flat translation maps.
 *
 * Used by the Import Wizard preview, the History "compare versions" overlay,
 * and the bulk-publish dialog summary.
 *
 *   - `added`    : keys present in `next` but not in `prev`
 *   - `removed`  : keys present in `prev` but not in `next`
 *   - `modified` : keys present in both with a different value
 *   - `unchanged`: keys present in both with the same value (optional, used
 *                  by the wizard's "X identical" counter)
 *
 * Both inputs are flat dot-notation maps from `flattenKeys()`.
 */
export interface TranslationDiff {
  added: string[];
  removed: string[];
  modified: Array<{ key: string; from: string; to: string }>;
  unchanged: string[];
}

export function diffTranslations(
  prev: Record<string, string>,
  next: Record<string, string>,
): TranslationDiff {
  const added: string[] = [];
  const removed: string[] = [];
  const modified: Array<{ key: string; from: string; to: string }> = [];
  const unchanged: string[] = [];

  // Walk next first to detect added + modified + unchanged.
  for (const [key, value] of Object.entries(next)) {
    if (!(key in prev)) {
      added.push(key);
    } else if (prev[key] !== value) {
      modified.push({ key, from: prev[key] as string, to: value });
    } else {
      unchanged.push(key);
    }
  }

  // Second pass for removals.
  for (const key of Object.keys(prev)) {
    if (!(key in next)) removed.push(key);
  }

  // Stable, alphabetical ordering so diff output is reproducible.
  added.sort();
  removed.sort();
  unchanged.sort();
  modified.sort((a, b) => a.key.localeCompare(b.key));

  return { added, removed, modified, unchanged };
}
