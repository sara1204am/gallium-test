// Shared (client-safe) model for describing what a copilot command will do and
// how big the change is, so the designer can preview + gate by impact before
// applying. The server (canvas-ops) emits AiChange[]; computeImpact() aggregates.
// Lives in @ga10/shared so both the client (designer drawers) and the server
// (copilot route + canvas-ops) consume one contract — src/server must not reach
// into src/lib (apps/web/AGENTS.md).

export type AiChangeKind = 'edit' | 'add' | 'remove' | 'theme';

/** Which facets of an element an edit touched (for a readable summary). */
export type AiAspect = 'position' | 'size' | 'color' | 'font' | 'text' | 'visibility' | 'props';

export interface AiChange {
  kind: AiChangeKind;
  /** Element type involved (text, table, chart…); absent for theme. */
  elementType?: string;
  /** For 'edit': the facets that changed. */
  aspects?: AiAspect[];
}

export type AiImpactLevel = 'local' | 'partial' | 'medium' | 'global';

export interface AiImpact {
  modified: number;
  added: number;
  removed: number;
  level: AiImpactLevel;
}

/**
 * Aggregate a change list into counts + an impact level. The level drives the
 * confirmation gate: 'local' applies directly (undoable), the rest ask first.
 */
export function computeImpact(changes: AiChange[]): AiImpact {
  let modified = 0;
  let added = 0;
  let removed = 0;
  for (const c of changes) {
    if (c.kind === 'add') added++;
    else if (c.kind === 'remove') removed++;
    else modified++; // 'edit' and 'theme' read as modifications
  }
  const total = modified + added + removed;
  let level: AiImpactLevel;
  if (removed >= 2 || total >= 8) level = 'global';
  else if (removed >= 1 || added >= 2 || modified >= 4) level = 'medium';
  else if (added >= 1 || modified >= 2) level = 'partial';
  else level = 'local';
  return { modified, added, removed, level };
}
