// Form Builder v3a DSL — public API.
// Use `parse(expr)` for authoring-time validation; `evaluate(ast, ctx)` at fill-in time.
// `detectCycle` is for form-load: builds the calc dep graph and refuses cycles.

import { parse } from './parser';
import { evaluate } from './evaluator';

export { tokenize, type Token, type TokKind, LexError } from './lexer';
export {
  parse, collectRefs, ALLOWED_FUNCTIONS,
  type AstNode, type BinOp, ParseError,
} from './parser';
export {
  evaluate, toBool, toNum, toStr,
  type EvalCtx, EvalError,
} from './evaluator';

/**
 * Walk a calc-block dep graph and return the first cycle found, or null
 * if the graph is acyclic. `deps.get(field)` lists the fields the calc
 * for `field` watches (i.e. its inputs).
 */
export function detectCycle(deps: Map<string, string[]>): string[] | null {
  const visited = new Set<string>();
  const onStack = new Set<string>();
  const pathStack: string[] = [];

  function dfs(node: string): string[] | null {
    if (onStack.has(node)) {
      const idx = pathStack.indexOf(node);
      return [...pathStack.slice(idx), node];
    }
    if (visited.has(node)) return null;
    visited.add(node);
    onStack.add(node);
    pathStack.push(node);
    for (const child of deps.get(node) ?? []) {
      const cycle = dfs(child);
      if (cycle) return cycle;
    }
    onStack.delete(node);
    pathStack.pop();
    return null;
  }

  for (const node of deps.keys()) {
    if (!visited.has(node)) {
      const cycle = dfs(node);
      if (cycle) return cycle;
    }
  }
  return null;
}

/**
 * Convenience: parse + evaluate in one shot. Throws ParseError on bad
 * input. Use the two-step form for authoring (parse once, evaluate many).
 */
export function evalExpr(src: string, ctx: Record<string, unknown> = {}): unknown {
  return evaluate(parse(src), ctx);
}
