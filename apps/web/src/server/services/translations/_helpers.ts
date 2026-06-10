/**
 * Shared helpers used by every translations.service.
 *
 * - `keyPathToCode` derives the SQL-safe SCREAMING_SNAKE_CASE code from a
 *   dot-notation keyPath. Matches the bootstrap convention so a key created
 *   manually has the same code shape as one imported from messages/*.json.
 * - `KEY_PATH_REGEX` is the FR-10 validation rule. Exported as a constant so
 *   both the Zod schema and the service share it. The client mirrors this in
 *   `app/(dashboard)/admin/translations/_components/_helpers.ts` (the hard
 *   server/client boundary forbids a single import); the two MUST stay in sync.
 * - `computeKeyStatus` derives the prototype's `"Complete" | "Incomplete" |
 *   "Draft" | "Orphaned"` label from the value map. Pure — no DB calls.
 */
import type { TranslationValueStatus } from '@prisma/client';

export const KEY_PATH_REGEX = /^[a-zA-Z0-9._-]+$/;

export function keyPathToCode(keyPath: string): string {
  return keyPath.toUpperCase().replace(/[.-]/g, '_');
}

export type KeyStatusLabel = 'Complete' | 'Incomplete' | 'Draft' | 'Orphaned';

export interface ValueLike {
  value: string;
  status: TranslationValueStatus;
}

export function computeKeyStatus(
  values: Array<ValueLike & { languageCode: string }>,
  langCodes: string[],
  isOrphaned: boolean,
): KeyStatusLabel {
  if (isOrphaned) return 'Orphaned';
  // Index by language code for O(1) lookup.
  const byLang = new Map<string, ValueLike>();
  for (const v of values) byLang.set(v.languageCode, v);
  let hasDraft = false;
  let hasMissing = false;
  for (const code of langCodes) {
    const row = byLang.get(code);
    if (!row || row.value === '') {
      hasMissing = true;
      continue;
    }
    if (row.status === 'DRAFT') hasDraft = true;
  }
  if (hasMissing && hasDraft) return 'Incomplete';
  if (hasMissing) return 'Incomplete';
  if (hasDraft) return 'Draft';
  return 'Complete';
}

/** namespace = first dot segment of keyPath. */
export function namespaceOf(keyPath: string): string {
  const i = keyPath.indexOf('.');
  return i === -1 ? keyPath : keyPath.slice(0, i);
}
