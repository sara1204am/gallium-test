// Report Designer — format-hint options (RD-2).
//
// The set of value-formatter hints offered in the field / KPI / table-column
// property editors. Mirrors the `FormatHint` union in `../elements/format.ts`.

import type { FormatHint } from '../elements/format';

/** All offered formatter hints, in menu order. */
export const FORMAT_HINTS: readonly FormatHint[] = [
  'text',
  'number',
  'integer',
  'currency',
  'percent',
  'date',
  'datetime',
  'boolean',
] as const;
