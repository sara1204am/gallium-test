// Structured conditional-logic model (`showOn`) for the Form Engine runtime.
//
// This REPLACES the string `visibleIf` DSL as the canonical conditional model.
// It is a JSON, serializable, allowlisted structure — there is NO `eval` and no
// expression compilation. The same model drives field VISIBILITY (`showOn`) and
// conditional `required` / `disabled` (`requiredIf` / `disabledIf`).
//
// The shape mirrors the zn45 reference model (reimplemented in React, not
// imported): a recursive AND/OR tree of leaf conditions. See
// docs/superpowers/specs/2026-06-12-form-engine-rework-design.md §1.2.

/** Comparison operators understood by the structured evaluator (zn45 parity). */
export type ShowOnOperator =
  | 'eq'
  | 'neq'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'empty'
  | 'present'
  | 'startsWith'
  | 'endsWith'
  | 'contains';

/** A single leaf condition: compare another field's value against `value`. */
export interface ShowOnCondition {
  /** The `name` of the field whose value is tested. */
  field: string;
  operator: ShowOnOperator;
  /** Right-hand operand. Omitted for the unary `empty` / `present` operators. */
  value?: unknown;
}

/** A recursive AND/OR group of conditions. */
export interface ShowOnGroup {
  op: 'AND' | 'OR';
  conditions: ShowOnNode[];
}

/** A node in the structured logic tree — either a leaf or a group. */
export type ShowOnNode = ShowOnCondition | ShowOnGroup;

/** The structured `showOn` payload carried on a field. */
export interface ShowOn {
  condition: ShowOnNode;
}

export function isShowOnGroup(node: ShowOnNode): node is ShowOnGroup {
  return (node as ShowOnGroup).op === 'AND' || (node as ShowOnGroup).op === 'OR';
}

function isEmpty(v: unknown): boolean {
  if (v === null || v === undefined) return true;
  if (typeof v === 'string') return v.trim() === '';
  if (Array.isArray(v)) return v.length === 0;
  return false;
}

/** Loose equality: numeric when both coerce to finite numbers, else string. */
function looseEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (isEmpty(a) && isEmpty(b)) return true;
  const na = Number(a);
  const nb = Number(b);
  if (a !== '' && b !== '' && Number.isFinite(na) && Number.isFinite(nb)) {
    return na === nb;
  }
  return String(a ?? '') === String(b ?? '');
}

function compareNumeric(
  a: unknown,
  b: unknown,
  cmp: (x: number, y: number) => boolean,
): boolean {
  const na = Number(a);
  const nb = Number(b);
  if (!Number.isFinite(na) || !Number.isFinite(nb)) return false;
  return cmp(na, nb);
}

/** Evaluate one leaf condition against a flat values map (keyed by field name). */
export function evaluateCondition(
  cond: ShowOnCondition,
  values: Record<string, unknown>,
): boolean {
  const actual = values[cond.field];
  switch (cond.operator) {
    case 'eq':
      return looseEqual(actual, cond.value);
    case 'neq':
      return !looseEqual(actual, cond.value);
    case 'gt':
      return compareNumeric(actual, cond.value, (x, y) => x > y);
    case 'gte':
      return compareNumeric(actual, cond.value, (x, y) => x >= y);
    case 'lt':
      return compareNumeric(actual, cond.value, (x, y) => x < y);
    case 'lte':
      return compareNumeric(actual, cond.value, (x, y) => x <= y);
    case 'empty':
      return isEmpty(actual);
    case 'present':
      return !isEmpty(actual);
    case 'startsWith':
      return String(actual ?? '').startsWith(String(cond.value ?? ''));
    case 'endsWith':
      return String(actual ?? '').endsWith(String(cond.value ?? ''));
    case 'contains':
      if (Array.isArray(actual)) {
        return actual.some((item) => looseEqual(item, cond.value));
      }
      return String(actual ?? '').includes(String(cond.value ?? ''));
    default: {
      // Exhaustiveness guard — an unknown operator never silently passes.
      const _never: never = cond.operator;
      return Boolean(_never);
    }
  }
}

/** Evaluate a structured logic node (recursive). Empty group → `true`. */
export function evaluateNode(
  node: ShowOnNode,
  values: Record<string, unknown>,
): boolean {
  if (isShowOnGroup(node)) {
    if (node.conditions.length === 0) return true;
    return node.op === 'AND'
      ? node.conditions.every((c) => evaluateNode(c, values))
      : node.conditions.some((c) => evaluateNode(c, values));
  }
  return evaluateCondition(node, values);
}

/**
 * Top-level entry: should a field with this `showOn` be shown / satisfy its
 * conditional flag, given the current form values? Undefined `showOn` → `true`
 * (no condition means always-on). Never throws — a malformed node fails OPEN
 * for visibility-style use (callers that need fail-closed should pre-validate).
 */
export function evaluateShowOn(
  showOn: ShowOn | undefined | null,
  values: Record<string, unknown>,
): boolean {
  if (!showOn || !showOn.condition) return true;
  try {
    return evaluateNode(showOn.condition, values);
  } catch {
    return true;
  }
}

/** Collect every field `name` referenced by a structured `showOn` node. */
export function collectShowOnRefs(
  node: ShowOnNode,
  out: Set<string> = new Set(),
): Set<string> {
  if (isShowOnGroup(node)) {
    for (const c of node.conditions) collectShowOnRefs(c, out);
  } else {
    out.add(node.field);
  }
  return out;
}
