// REQ-19 Phase 5: read-time reconciliation of a captured response against the
// current form schema. A response is stored against a pinned
// `form_definition_version` snapshot; by the time it is read the live schema may
// have added, removed, or retyped fields. This PURE function reconciles the two
// without any I/O so it can be unit-tested in isolation and reused at read time.

export interface ReconcileField {
  name: string;
  type: string;
}

export interface Reconciliation {
  /** Reconciled values, keyed by current-schema field name. */
  values: Record<string, unknown>;
  /** Names present in the current schema but missing in the response (filled with null). */
  added: string[];
  /** Response keys absent from the current schema (dropped). */
  removed: string[];
  /** Names in both pinned & current whose type differs from the pinned snapshot. */
  typeChanged: string[];
}

/**
 * Reconcile captured response values against the current schema.
 *
 * Rules (deterministic, order-stable, never throws):
 * - keep values for names in BOTH the response and the current schema;
 * - ADD current-only names with value `null` (recorded in `added`);
 * - DROP response keys not in the current schema (recorded in `removed`);
 * - when a name exists in both the pinned and current schema but the `type`
 *   differs, keep the value but record the name in `typeChanged`.
 */
export function reconcileResponseValues(
  capturedValues: Record<string, unknown>,
  pinnedFields: ReconcileField[],
  currentFields: ReconcileField[],
): Reconciliation {
  // Current schema lookups: a Set for membership, a Map for type comparison.
  const currentTypeByName = new Map<string, string>();
  for (const f of currentFields) {
    // First definition wins; duplicates in the schema are ignored deterministically.
    if (!currentTypeByName.has(f.name)) currentTypeByName.set(f.name, f.type);
  }
  const pinnedTypeByName = new Map<string, string>();
  for (const f of pinnedFields) {
    if (!pinnedTypeByName.has(f.name)) pinnedTypeByName.set(f.name, f.type);
  }

  const values: Record<string, unknown> = {};
  const removed: string[] = [];
  const typeChanged: string[] = [];

  // Walk the captured values in their original key order. Keep the ones the
  // current schema still knows about; drop the rest.
  for (const key of Object.keys(capturedValues)) {
    if (currentTypeByName.has(key)) {
      values[key] = capturedValues[key];
    } else {
      removed.push(key);
    }
  }

  // Walk the current schema in its declared order. Anything not already carried
  // over from the response is an addition, filled with null.
  const added: string[] = [];
  for (const f of currentFields) {
    if (!(f.name in values)) {
      values[f.name] = null;
      added.push(f.name);
    }
  }

  // Type drift: only meaningful for names present in BOTH pinned & current
  // schemas. Compare the pinned (capture-time) type against the current type.
  for (const [name, currentType] of currentTypeByName) {
    const pinnedType = pinnedTypeByName.get(name);
    if (pinnedType !== undefined && pinnedType !== currentType) {
      typeChanged.push(name);
    }
  }

  return { values, added, removed, typeChanged };
}
