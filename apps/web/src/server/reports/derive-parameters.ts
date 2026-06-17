import type { Datasource, ParameterDef } from '@ga10/shared';

const TOKEN_RE = /\{\{\s*([\w.]+)\s*\}\}/g;

// System tokens are injected by the resolver, not entered by the user.
const SYSTEM_TOKENS = new Set(['currentUser', 'currentDate', 'reportId', 'reportHash', 'verifyUrl']);

function collectWhereTokens(where: unknown, acc: Set<string>): void {
  if (typeof where === 'string') {
    for (const m of where.matchAll(TOKEN_RE)) {
      const name = m[1];
      if (name) acc.add(name.trim());
    }
    return;
  }
  if (Array.isArray(where)) {
    for (const item of where) collectWhereTokens(item, acc);
    return;
  }
  if (where && typeof where === 'object') {
    for (const v of Object.values(where)) collectWhereTokens(v, acc);
  }
}

// Derives the template-level `parameters` from its datasources so the generation
// prompt (which reads template.parameters) stays in sync with what each datasource
// actually needs (its `params`, declared next to the `where` that uses them).
//
// Precedence: explicit `datasource.params` (rich: type/label) win; any `{{token}}`
// used in a where but not declared is added as a plain string; manual template
// params not tied to any datasource are preserved.
export function deriveTemplateParameters(
  datasources: Datasource[],
  existing: ParameterDef[] = [],
): ParameterDef[] {
  const byName = new Map<string, ParameterDef>();

  // 1. Explicit declarations on each datasource.
  for (const ds of datasources) {
    for (const p of ds.params ?? []) {
      if (p?.name) byName.set(p.name, p);
    }
  }

  // 2. Defensive: tokens referenced in a where clause but never declared.
  for (const ds of datasources) {
    const tokens = new Set<string>();
    collectWhereTokens(ds.where, tokens);
    for (const tok of tokens) {
      const base = tok.split('.')[0] ?? tok;
      if (SYSTEM_TOKENS.has(base) || tok.includes('.')) continue; // system / nested path
      if (!byName.has(tok)) byName.set(tok, { name: tok, type: 'string', required: true });
    }
  }

  // 3. Preserve manual template params not driven by a datasource.
  const datasourceNames = new Set(byName.keys());
  for (const p of existing) {
    if (p?.name && !datasourceNames.has(p.name)) byName.set(p.name, p);
  }

  return [...byName.values()];
}
