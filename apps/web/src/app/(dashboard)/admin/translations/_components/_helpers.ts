/**
 * Shared client-side helpers for the Translation Manager `_components`.
 *
 * Single source of truth for module-local pure helpers so individual
 * components stop carrying drifting local copies (spec §3.5 #13/#14).
 *
 * NOTE(boundary): this is a client file (`src/app/**`). The server keeps its
 * own copy of `KEY_PATH_REGEX` in
 * `src/server/services/translations/_helpers.ts` because the hard
 * server/client boundary forbids the server importing from `src/app`/`src/lib`.
 * The two regexes MUST stay in sync — both encode the FR-10 keyPath rule.
 */

/** FR-10 keyPath validation rule: letters, digits, underscores, dots, hyphens. */
export const KEY_PATH_REGEX = /^[a-zA-Z0-9._-]+$/;

/** Escape a string so it can be embedded literally inside a `RegExp`. */
export function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
