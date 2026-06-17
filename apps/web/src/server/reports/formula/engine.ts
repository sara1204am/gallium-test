import * as formulajs from '@formulajs/formulajs';
import { getClientForTask } from '@/server/ai/providers/policy';
import type { SystemContext } from './functions';
import { resolveTokens, builtinAggregate, buildVerifyUrl } from './functions';

export type { SystemContext };

export interface FormulaContext {
  system: SystemContext;
  data: Record<string, unknown>;
  rows?: Record<string, unknown>[];
}

/**
 * Result of evaluating a formula (finding P1-5). Evaluation NEVER throws — a bad
 * expression, unknown function, or runtime error is captured in `error` with
 * `value: undefined`, so the render path can degrade gracefully (render an empty
 * cell + log) instead of failing the whole report.
 */
export interface FormulaResult {
  value: unknown;
  error?: string;
}

// ⚠️ SECURITY: NEVER eval() user expressions — always use @formulajs/formulajs sandbox
// The formula.js functions execute in the library's own scope, not in eval().
function evaluateFormulaExpression(
  expr: string,
  ctx: FormulaContext,
): unknown {
  // Replace {{token}} references with their resolved values first
  const resolved = resolveTokens(expr, ctx.system, ctx.data);

  // Parse and evaluate as a formulajs expression
  // Pattern: FUNCTION_NAME(arg1, arg2, ...)
  const match = resolved.match(/^([A-Z_]+)\((.*)?\)$/s);
  if (!match) return resolved; // If not a function call, return as-is (string value)

  const [, fnName, argsStr = ''] = match;
  const fn = (formulajs as Record<string, unknown>)[fnName ?? ''];
  if (typeof fn !== 'function') {
    throw new Error(`Formula: unknown function '${fnName}'`);
  }

  // Simple argument parser — handles numbers, strings, and array references
  const args = parseFormulaArgs(argsStr, ctx);
  // AI: any allowed because @formulajs/formulajs doesn't expose typed function signatures
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (fn as (...args: any[]) => unknown)(...args);
}

function parseFormulaArgs(argsStr: string, ctx: FormulaContext): unknown[] {
  if (!argsStr.trim()) return [];
  // Split on top-level commas (not inside brackets)
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of argsStr) {
    if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth === 0) {
      parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());

  return parts.map((part) => {
    // Quoted string
    if ((part.startsWith('"') && part.endsWith('"')) ||
        (part.startsWith("'") && part.endsWith("'"))) {
      return part.slice(1, -1);
    }
    // Number
    const num = Number(part);
    if (!Number.isNaN(num)) return num;
    // Array literal [val1, val2]
    if (part.startsWith('[') && part.endsWith(']')) {
      return JSON.parse(part);
    }
    // data.field reference
    if (part.startsWith('data.')) {
      const field = part.slice(5);
      return ctx.data[field];
    }
    // rows array (for SUMIF etc.)
    if (part === 'rows' && ctx.rows) {
      return ctx.rows;
    }
    return part;
  });
}

async function evaluateAiExpression(
  expr: string,
  ctx: FormulaContext,
): Promise<string> {
  const client = getClientForTask('summarize');

  // Supported: AI.summarize(textField), AI.detect_anomaly(numericField)
  const summarizeMatch = expr.match(/^AI\.summarize\((.+)\)$/);
  if (summarizeMatch) {
    const textRef = summarizeMatch[1]?.trim() ?? '';
    const text = String(ctx.data[textRef] ?? textRef);
    const result = await client.complete({
      system: 'You are a concise summarizer for report generation.',
      user: `Summarize in 1-2 sentences: ${text}`,
      maxTokens: 200,
    });
    return result.text;
  }

  const anomalyMatch = expr.match(/^AI\.detect_anomaly\((.+)\)$/);
  if (anomalyMatch) {
    const fieldRef = anomalyMatch[1]?.trim() ?? '';
    const values = ctx.rows?.map((r) => r[fieldRef]).filter((v) => typeof v === 'number');
    if (!values?.length) return 'No data';
    const result = await client.complete({
      system: 'You are an anomaly detection assistant for report generation.',
      user: `Detect anomalies in these values and respond with one sentence: ${values.join(', ')}`,
      maxTokens: 100,
    });
    return result.text;
  }

  throw new Error(`Formula: unsupported AI function in expression: ${expr}`);
}

async function evaluateFormulaInner(
  expr: string,
  ctx: FormulaContext,
): Promise<unknown> {
  // AI fields (async, calls LLM)
  if (expr.startsWith('AI.')) {
    return evaluateAiExpression(expr, ctx);
  }

  // Built-in aggregation shortcuts: COUNT(rows), SUM(rows.field), AVG(rows.field)
  const aggMatch = expr.match(/^(COUNT|SUM|AVG|MIN|MAX)\(rows\.?(\w+)?\)$/);
  if (aggMatch) {
    const [, fn, field] = aggMatch;
    const rows = ctx.rows ?? [];
    return builtinAggregate(
      fn as 'COUNT' | 'SUM' | 'AVG' | 'MIN' | 'MAX',
      rows,
      field ?? '',
    );
  }

  // System variable expansion: {{currentDate}}, {{reportHash}}, etc.
  if (expr.startsWith('{{') && expr.endsWith('}}')) {
    return resolveTokens(expr, ctx.system, ctx.data);
  }

  // formulajs sandbox expression
  return evaluateFormulaExpression(expr, ctx);
}

/**
 * Evaluate a formula expression to a {@link FormulaResult}. Never throws: any
 * failure (unknown function, parse error, AI error) is returned as
 * `{ value: undefined, error }` so a single bad formula can't abort the render.
 */
export async function evaluateFormula(
  expr: string,
  ctx: FormulaContext,
): Promise<FormulaResult> {
  if (!expr.trim()) return { value: '' };
  try {
    return { value: await evaluateFormulaInner(expr, ctx) };
  } catch (err) {
    return { value: undefined, error: err instanceof Error ? err.message : String(err) };
  }
}

// Resolve a CanvasElement's `formula` (or fall back to its `binding`) into a
// FormulaResult. Used by the render pre-pass to compute formula/aggregate cells.
export async function resolveElementFormulas(
  formula: string | undefined,
  binding: string | undefined,
  ctx: FormulaContext,
): Promise<FormulaResult> {
  if (formula) {
    return evaluateFormula(formula, ctx);
  }
  if (binding) {
    return { value: resolveTokens(`{{${binding}}}`, ctx.system, ctx.data) };
  }
  return { value: undefined };
}
