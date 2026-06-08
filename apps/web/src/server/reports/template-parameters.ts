import type { Datasource, ParameterDef } from '@ga10/shared';
import { deriveTemplateParameters } from './derive-parameters';
import { queryParams } from './queries';

// The EFFECTIVE parameters a template needs at generation time. Combines:
//   1. deriveTemplateParameters — datasource.params + {{where}} tokens + manual.
//   2. Params intrinsic to an `internal` datasource's whitelisted query (its
//      `queryKey`), which live in the server registry, NOT on the datasource.
//
// This makes the generation dialog + the generate route prompt for / accept the
// params an internal query reads (e.g. beneficiary-list → officeId, status) even
// when the template's `parameters` column is empty/stale. Static and prisma
// sources are unaffected (they declare no internal queryKey).
export function effectiveTemplateParameters(
  datasources: Datasource[],
  existing: ParameterDef[] = [],
): ParameterDef[] {
  const byName = new Map<string, ParameterDef>();

  for (const p of deriveTemplateParameters(datasources, existing)) {
    if (p?.name) byName.set(p.name, p);
  }

  for (const ds of datasources) {
    if (ds.type === 'internal' && ds.queryKey) {
      for (const p of queryParams[ds.queryKey] ?? []) {
        if (p?.name && !byName.has(p.name)) byName.set(p.name, p);
      }
    }
  }

  return [...byName.values()];
}
