// Form Builder v3a DSL — evaluator.
// Walks the AST against a flat field-values map. Functions are allowlisted
// (see ALLOWED_FUNCTIONS in parser.ts). Pure, deterministic, no I/O.

import type { AstNode } from './parser';

const MS_PER_DAY = 86_400_000;

export type EvalCtx = Record<string, unknown>;

export class EvalError extends Error {
  constructor(message: string) { super(message); }
}

function toNum(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'string') { const n = Number(v); return Number.isFinite(n) ? n : 0; }
  if (typeof v === 'boolean') return v ? 1 : 0;
  return 0;
}

function toStr(v: unknown): string {
  if (v == null) return '';
  return String(v);
}

function toBool(v: unknown): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0 && !Number.isNaN(v);
  if (typeof v === 'string') return v.length > 0 && v.toLowerCase() !== 'false';
  if (Array.isArray(v)) return v.length > 0;
  return v != null;
}

const FUNCTIONS: Record<string, (args: unknown[]) => unknown> = {
  min: (a) => a.length ? Math.min(...a.map(toNum)) : 0,
  max: (a) => a.length ? Math.max(...a.map(toNum)) : 0,
  abs: ([x]) => Math.abs(toNum(x)),
  floor: ([x]) => Math.floor(toNum(x)),
  ceil: ([x]) => Math.ceil(toNum(x)),
  round: ([x, d]) => {
    const f = 10 ** toNum(d ?? 0);
    return Math.round(toNum(x) * f) / f;
  },
  sum: (a) => a.reduce<number>((s, v) => s + toNum(v), 0),
  avg: (a) => a.length ? a.reduce<number>((s, v) => s + toNum(v), 0) / a.length : 0,
  if: ([c, t, f]) => toBool(c) ? t : f,
  coalesce: (a) => a.find((v) => v != null && v !== '') ?? '',
  len: ([x]) => toStr(x).length,
  daysBetween: ([a, b]) => {
    const ta = new Date(toStr(a)).getTime();
    const tb = new Date(toStr(b)).getTime();
    if (!Number.isFinite(ta) || !Number.isFinite(tb)) return 0;
    return Math.floor((tb - ta) / MS_PER_DAY);
  },
  addDays: ([d, n]) => {
    const dt = new Date(toStr(d));
    if (!Number.isFinite(dt.getTime())) return '';
    dt.setTime(dt.getTime() + toNum(n) * MS_PER_DAY);
    return dt.toISOString().slice(0, 10);
  },
  formatDate: ([d, locale]) => {
    const dt = new Date(toStr(d));
    if (!Number.isFinite(dt.getTime())) return '';
    try {
      return dt.toLocaleDateString(toStr(locale || 'en-US'));
    } catch {
      return dt.toISOString().slice(0, 10);
    }
  },
  parseDate: ([s]) => {
    const dt = new Date(toStr(s));
    return Number.isFinite(dt.getTime()) ? dt.toISOString().slice(0, 10) : '';
  },
  lower: ([s]) => toStr(s).toLowerCase(),
  upper: ([s]) => toStr(s).toUpperCase(),
  trim: ([s]) => toStr(s).trim(),
};

export function evaluate(node: AstNode, ctx: EvalCtx = {}): unknown {
  switch (node.kind) {
    case 'num': return node.value;
    case 'str': return node.value;
    case 'bool': return node.value;
    case 'ref': {
      const v = ctx[node.name];
      return v === undefined ? null : v;
    }
    case 'unary': {
      if (node.op === '!') return !toBool(evaluate(node.operand, ctx));
      return -toNum(evaluate(node.operand, ctx));
    }
    case 'binary': {
      if (node.op === '&&') {
        const l = evaluate(node.left, ctx);
        return toBool(l) ? evaluate(node.right, ctx) : l;
      }
      if (node.op === '||') {
        const l = evaluate(node.left, ctx);
        return toBool(l) ? l : evaluate(node.right, ctx);
      }
      const l = evaluate(node.left, ctx);
      const r = evaluate(node.right, ctx);
      switch (node.op) {
        case '+':
          // String concat if either side is a string. Otherwise numeric.
          if (typeof l === 'string' || typeof r === 'string') return toStr(l) + toStr(r);
          return toNum(l) + toNum(r);
        case '-': return toNum(l) - toNum(r);
        case '*': return toNum(l) * toNum(r);
        case '/': { const d = toNum(r); return d === 0 ? 0 : toNum(l) / d; }
        case '%': { const d = toNum(r); return d === 0 ? 0 : toNum(l) % d; }
        case '==': return looseEq(l, r);
        case '!=': return !looseEq(l, r);
        case '<': return toNum(l) < toNum(r);
        case '<=': return toNum(l) <= toNum(r);
        case '>': return toNum(l) > toNum(r);
        case '>=': return toNum(l) >= toNum(r);
      }
      throw new EvalError(`Unknown binary op: ${node.op}`);
    }
    case 'ternary':
      return toBool(evaluate(node.cond, ctx))
        ? evaluate(node.then, ctx)
        : evaluate(node.else_, ctx);
    case 'call': {
      const fn = FUNCTIONS[node.fn];
      if (!fn) throw new EvalError(`Function not implemented: ${node.fn}`);
      const args = node.args.map((a) => evaluate(a, ctx));
      return fn(args);
    }
  }
}

function looseEq(l: unknown, r: unknown): boolean {
  if (l === r) return true;
  if (l == null && r == null) return true;
  if (l == null || r == null) return false;
  if (typeof l === 'number' || typeof r === 'number') return toNum(l) === toNum(r);
  return toStr(l) === toStr(r);
}

export { toBool, toNum, toStr };
