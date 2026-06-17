// Reference-aware field rename (REQUIREMENTS R11, core).
//
// Renaming a field `name` must rewrite EVERY reference to it across the form so
// no expression is left dangling: structured `showOn` / `requiredIf` /
// `disabledIf` conditions, and the legacy string expressions (`visibleIf`,
// XLSForm-style `constraint` / `calculate`) that reference fields via `{name}`.
//
// Pure & deterministic — returns a new tree (deep-cloned along the touched path)
// plus a count of rewritten references. The authoring tree editor calls this on
// a rename; the DnD/tree UI itself is separate.

import type { FormField } from '../types/forms';
import type { FormNode, RepeatableNode } from './nodes';
import { isRepeatableNode, isStructuralNode } from './nodes';
import type { ShowOn, ShowOnNode } from './show-on';
import { isShowOnGroup } from './show-on';

interface RenameCounter {
  count: number;
}

function renameShowOnNode(node: ShowOnNode, oldName: string, newName: string, c: RenameCounter): ShowOnNode {
  if (isShowOnGroup(node)) {
    return { ...node, conditions: node.conditions.map((n) => renameShowOnNode(n, oldName, newName, c)) };
  }
  if (node.field === oldName) {
    c.count++;
    return { ...node, field: newName };
  }
  return node;
}

function renameShowOn(showOn: ShowOn | undefined, oldName: string, newName: string, c: RenameCounter): ShowOn | undefined {
  if (!showOn?.condition) return showOn;
  return { condition: renameShowOnNode(showOn.condition, oldName, newName, c) };
}

/** Rewrite `{oldName}` DSL references in a string expression. */
function renameExprRefs(expr: string | undefined, oldName: string, newName: string, c: RenameCounter): string | undefined {
  if (!expr) return expr;
  // Match `{ name }` with optional inner whitespace; replace only exact-name refs.
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
  // Safe: `oldName` is escaped (every regex metacharacter replaced with `\$&`) so
  // it is matched literally. The fixed `\{\s*…\s*\}` wrapper is linear with no
  // nested quantifiers — not vulnerable to ReDoS or pattern injection.
  const re = new RegExp(`\\{\\s*${oldName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\}`, 'g'); // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
  if (!re.test(expr)) return expr;
  return expr.replace(re, () => {
    c.count++;
    return `{${newName}}`;
  });
}

function renameInField(field: FormField, oldName: string, newName: string, c: RenameCounter): FormField {
  const out: FormField = { ...field };
  if (out.name === oldName) out.name = newName; // the renamed field itself
  out.showOn = renameShowOn(out.showOn, oldName, newName, c);
  out.requiredIf = renameShowOn(out.requiredIf, oldName, newName, c);
  out.disabledIf = renameShowOn(out.disabledIf, oldName, newName, c);
  const visibleIf = renameExprRefs(out.visibleIf, oldName, newName, c);
  if (visibleIf !== undefined) out.visibleIf = visibleIf;
  // XLSForm-style string expressions, when carried on the runtime field.
  const extra = out as unknown as { constraint?: string; calculate?: string };
  if (typeof extra.constraint === 'string') extra.constraint = renameExprRefs(extra.constraint, oldName, newName, c);
  if (typeof extra.calculate === 'string') extra.calculate = renameExprRefs(extra.calculate, oldName, newName, c);
  return out;
}

function renameInNodes(nodes: FormNode[], oldName: string, newName: string, c: RenameCounter): FormNode[] {
  return nodes.map((node) => {
    if (isStructuralNode(node)) {
      // Recurse into each container's child slot, preserving structure.
      const n = node as unknown as Record<string, unknown>;
      const clone = { ...node } as unknown as Record<string, unknown>;
      if (Array.isArray(n.fields)) clone.fields = renameInNodes(n.fields as FormNode[], oldName, newName, c);
      if (Array.isArray(n.columns)) clone.columns = (n.columns as Array<{ fields: FormNode[] }>).map((col) => ({ ...col, fields: renameInNodes(col.fields, oldName, newName, c) }));
      if (Array.isArray(n.items)) clone.items = (n.items as Array<{ fields: FormNode[] }>).map((it) => ({ ...it, fields: renameInNodes(it.fields, oldName, newName, c) }));
      if (Array.isArray(n.tabs)) clone.tabs = (n.tabs as Array<{ fields: FormNode[] }>).map((tb) => ({ ...tb, fields: renameInNodes(tb.fields, oldName, newName, c) }));
      if (Array.isArray(n.steps)) clone.steps = (n.steps as Array<{ fields: FormNode[] }>).map((st) => ({ ...st, fields: renameInNodes(st.fields, oldName, newName, c) }));
      // a container may also carry a showOn
      if ((clone as { showOn?: ShowOn }).showOn) {
        (clone as { showOn?: ShowOn }).showOn = renameShowOn((clone as { showOn?: ShowOn }).showOn, oldName, newName, c);
      }
      return clone as unknown as FormNode;
    }
    if (isRepeatableNode(node)) {
      const r = node as RepeatableNode;
      const renamed = renameInField(r as unknown as FormField, oldName, newName, c) as unknown as RepeatableNode;
      return { ...renamed, fields: renameInNodes(r.fields, oldName, newName, c) };
    }
    return renameInField(node as FormField, oldName, newName, c);
  });
}

export interface RenameResult {
  nodes: FormNode[];
  /** How many references (beyond the field's own name) were rewritten. */
  refsRewritten: number;
}

/**
 * Rename a field across a form tree: the field's own `name` plus every reference
 * to it in other fields' structured `showOn`/`requiredIf`/`disabledIf` and string
 * `visibleIf`/`constraint`/`calculate` expressions. Returns a new tree.
 */
export function renameField(nodes: FormNode[], oldName: string, newName: string): RenameResult {
  if (oldName === newName) return { nodes, refsRewritten: 0 };
  const c: RenameCounter = { count: 0 };
  const result = renameInNodes(nodes, oldName, newName, c);
  return { nodes: result, refsRewritten: c.count };
}
