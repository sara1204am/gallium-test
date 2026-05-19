// Form Engine — XLSForm expression validator.
//
// FE-5 (field-detail panel). Client-side syntax + semantic validator for
// the XLSForm expressions a leaf field carries — `calculation`, `relevant`,
// `constraint`. Pure regex + symbol-table lookup; no backend, no AI.
//
// Ported from casper-zn45/form-engine-ui/lib/fe-expression-validator.js
// (behavioural spec). Design principle: false positives are worse than
// false negatives — when in doubt, return `valid`.

/** Which XLSForm expression slot is being validated. */
export type ExpressionKind = 'calculation' | 'relevant' | 'constraint';

/** Result of validating one expression. */
export interface ExpressionValidationResult {
  valid: boolean;
  /** Hard error i18n key (under `formEngine.editor.exprError`) or `null`. */
  errorKey: string | null;
  /** Soft warning i18n key (under `formEngine.editor.exprWarning`) or `null`. */
  warningKey: string | null;
  /** Field names referenced via `${field}` syntax. */
  references: string[];
  /** Unknown field name carried by `errorKey === 'unknownField'`. */
  unknownField?: string;
  /** Parenthesis-count carried by `errorKey === 'missingParens'`. */
  missingCount?: number;
}

const REFERENCE_RE = /\$\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g;

/** Field references like `${field_name}`. */
export function extractReferences(expr: string): string[] {
  const out: string[] = [];
  REFERENCE_RE.lastIndex = 0;
  let m = REFERENCE_RE.exec(expr);
  while (m !== null) {
    out.push(m[1] as string);
    m = REFERENCE_RE.exec(expr);
  }
  return out;
}

/** Blank out string literals so bracket checks ignore parens inside them. */
function stripStringLiterals(expr: string): string {
  return expr
    .replace(/'(?:[^'\\]|\\.)*'/g, "''")
    .replace(/"(?:[^"\\]|\\.)*"/g, '""');
}

function checkBalancedParens(
  stripped: string,
): { errorKey: string; missingCount?: number } | null {
  let depth = 0;
  for (const c of stripped) {
    if (c === '(') depth += 1;
    else if (c === ')') {
      depth -= 1;
      if (depth < 0) return { errorKey: 'extraParen' };
    }
  }
  if (depth > 0) return { errorKey: 'missingParens', missingCount: depth };
  return null;
}

function checkBalancedFieldBraces(
  stripped: string,
): { errorKey: string; unknownField?: string } | null {
  const opens = (stripped.match(/\$\{/g) ?? []).length;
  let idx = 0;
  let matched = 0;
  for (;;) {
    const start = stripped.indexOf('${', idx);
    if (start === -1) break;
    const end = stripped.indexOf('}', start + 2);
    if (end === -1) return { errorKey: 'unclosedRef' };
    const inner = stripped.substring(start + 2, end);
    if (inner.indexOf('${') !== -1) return { errorKey: 'nestedRef' };
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(inner)) {
      return { errorKey: 'malformedRef', unknownField: inner };
    }
    matched += 1;
    idx = end + 1;
  }
  if (matched !== opens) return { errorKey: 'unbalancedRef' };
  return null;
}

function checkForeignOperators(stripped: string): string | null {
  if (/==/.test(stripped)) return 'jsEquality';
  if (/&&/.test(stripped)) return 'jsAnd';
  if (/\|\|/.test(stripped)) return 'jsOr';
  return null;
}

/**
 * Validate an XLSForm expression against the set of known field names.
 * `knownFields` may be empty to skip the reference-existence check.
 */
export function validateExpression(
  expression: string | null | undefined,
  knownFields: ReadonlySet<string>,
  kind: ExpressionKind,
): ExpressionValidationResult {
  const base: ExpressionValidationResult = {
    valid: true,
    errorKey: null,
    warningKey: null,
    references: [],
  };
  if (expression == null) return base;
  const expr = String(expression).trim();
  if (!expr) return base;

  const stripped = stripStringLiterals(expr);

  const parenErr = checkBalancedParens(stripped);
  if (parenErr) {
    return {
      ...base,
      valid: false,
      errorKey: parenErr.errorKey,
      missingCount: parenErr.missingCount,
    };
  }

  const braceErr = checkBalancedFieldBraces(stripped);
  if (braceErr) {
    return {
      ...base,
      valid: false,
      errorKey: braceErr.errorKey,
      unknownField: braceErr.unknownField,
    };
  }

  const opErr = checkForeignOperators(stripped);
  if (opErr) return { ...base, valid: false, errorKey: opErr };

  const refs = extractReferences(expr);
  base.references = refs;
  if (knownFields.size > 0) {
    for (const ref of refs) {
      if (!knownFields.has(ref)) {
        return { ...base, valid: false, errorKey: 'unknownField', unknownField: ref };
      }
    }
  }

  if (kind === 'calculation' && refs.length === 0) {
    base.warningKey = 'constantCalc';
  } else if (kind === 'relevant') {
    const looksBoolean =
      /[=<>]|(^|\s)(and|or|not)\s*\(|selected\s*\(|^\s*\$\{[a-zA-Z_][a-zA-Z0-9_]*\}\s*$/.test(
        stripped,
      );
    if (!looksBoolean && refs.length > 0) base.warningKey = 'nonBooleanRelevant';
  }

  return base;
}
