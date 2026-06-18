// Pure, testable relevance ranking for the command palette (Phase 1).
//
// Priority is explicit: exact > prefix > substring > keyword, with stable
// tie-breaks by recency (items visited recently float up) and frequency
// (visit count). The function is intentionally side-effect free so it can be
// unit-tested and applied cross-cuttingly over the aggregated result of the
// search providers (it does not know about entities).

export interface RankableHit {
  /** Primary field the term is matched against (e.g. a name/title). */
  name: string;
  /** Stable destination used for recency/frequency look-ups. */
  href: string;
  /** Optional secondary tokens (only used when name doesn't match). */
  keywords?: string[];
}

export interface RankContext {
  /** Raw search term (already stripped of any entity-filter prefix). */
  q: string;
  /** Set of hrefs the user has visited recently. */
  recents?: Set<string>;
  /** href → visit count, used as a soft tie-break. */
  freq?: Record<string, number>;
}

// Base bands are spaced far apart so a better match class always wins,
// regardless of the (bounded) recency/frequency boosts added on top.
const SCORE_EXACT = 1000;
const SCORE_PREFIX = 100;
const SCORE_SUBSTRING = 10;
const SCORE_KEYWORD = 5;
const SCORE_EMPTY = 1; // no term typed → everything is eligible (quick-access)

const RECENCY_BOOST = 3;
const FREQ_BOOST_PER_VISIT = 0.5;
const FREQ_BOOST_CAP = 5; // never let frequency cross a match-class boundary

/**
 * Score a single hit. Returns 0 when a term is present and nothing matches
 * (so callers can filter those out). With an empty term every hit is eligible.
 */
export function scoreHit(hit: RankableHit, ctx: RankContext): number {
  const q = ctx.q.trim().toLowerCase();
  const name = hit.name.toLowerCase();

  let base: number;
  if (!q) {
    base = SCORE_EMPTY;
  } else if (name === q) {
    base = SCORE_EXACT;
  } else if (name.startsWith(q)) {
    base = SCORE_PREFIX;
  } else if (name.includes(q)) {
    base = SCORE_SUBSTRING;
  } else if (hit.keywords?.some((k) => k.toLowerCase().includes(q))) {
    base = SCORE_KEYWORD;
  } else {
    return 0;
  }

  const recencyBoost = ctx.recents?.has(hit.href) ? RECENCY_BOOST : 0;
  const visits = Math.min(ctx.freq?.[hit.href] ?? 0, FREQ_BOOST_CAP);
  const freqBoost = visits * FREQ_BOOST_PER_VISIT;

  return base + recencyBoost + freqBoost;
}

/**
 * Rank a list of hits, dropping non-matches (when a term is present) and
 * sorting by descending score. The sort is stable for equal scores, so the
 * caller's input order is preserved as the final tie-break.
 */
export function rankResults<T extends RankableHit>(hits: T[], ctx: RankContext): T[] {
  return hits
    .map((hit, i) => ({ hit, i, score: scoreHit(hit, ctx) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((x) => x.hit);
}
