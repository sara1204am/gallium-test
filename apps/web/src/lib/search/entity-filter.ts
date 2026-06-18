// Quick per-entity filter parsing for the command palette (Phase 1).
//
// Lets the user scope a search by typing a short prefix:
//   `b:` → beneficiaries, `d:` → documents, `f:` → forms  (`r:` reports, Phase 6).
// The prefix is stripped from the effective term and the matched entity types
// are passed to the GET as `?types=...` (the backend honours it from Phase 3;
// until then the client also filters the displayed groups).

export type SearchEntityType =
  | 'beneficiaries'
  | 'documents'
  | 'forms'
  | 'reports'
  | 'offices'
  | 'users';

const PREFIX_MAP: Record<string, SearchEntityType> = {
  b: 'beneficiaries',
  d: 'documents',
  f: 'forms',
  r: 'reports',
  o: 'offices',
  u: 'users',
};

export interface ParsedQuery {
  /** Entity types to restrict to, or null when no prefix was used. */
  types: SearchEntityType[] | null;
  /** Single-letter prefix that was matched (for chip display), or null. */
  prefix: string | null;
  /** The search term with the prefix removed. */
  term: string;
}

/**
 * Parse a raw palette input into an optional entity scope plus the effective
 * term. Only a leading `x:` where `x` is a known prefix is treated as a filter;
 * anything else is returned verbatim as the term.
 */
export function parseEntityFilter(raw: string): ParsedQuery {
  const match = /^([a-zA-Z]):(.*)$/.exec(raw);
  const rawPrefix = match?.[1];
  const rest = match?.[2];
  if (rawPrefix !== undefined && rest !== undefined) {
    const key = rawPrefix.toLowerCase();
    const type = PREFIX_MAP[key];
    if (type) {
      return { types: [type], prefix: key, term: rest.trimStart() };
    }
  }
  return { types: null, prefix: null, term: raw };
}
