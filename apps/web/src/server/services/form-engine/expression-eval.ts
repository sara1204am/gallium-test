// Form Engine — XPath/XLSForm expression validation (publish-time, fail-safe).
//
// Produced by FE-3 (Form Engine → Gallium integration).
//
// Scope: `package-builder.service.ts` and `publish.service.ts` call
// `validateExpression` to check the `constraint` / `relevant` / `calculation`
// expressions carried on Form Engine leaf fields before a package is emitted
// or applied to the runtime tables.
//
// Design (integration-guide §4.3.1 — "fail-safe"):
//   - False positives are worse than false negatives. When in doubt, return
//     `valid: true`. The goal is catching obviously broken expressions
//     (unbalanced brackets, JS-style operators, unknown field references)
//     before a runtime renderer trips over them — NOT strict XPath parsing.
//   - `openrosa-xpath-evaluator` is the runtime evaluator; it needs a browser
//     DOM (`XPathEvaluator`, `document`) which is not guaranteed server-side.
//     So this module does a deeper structural parse here and treats any
//     evaluator-environment failure as PASS. The vendored evaluator stays the
//     authority at form-fill time in the renderer.
//
// Ported behaviour: casper-zn45/form-engine-ui/lib/fe-expression-validator.js
// (the structural validator). Its test cases are reproduced as fixtures in
// `expression-eval.test.ts`.

/** The kind of expression slot a string occupies on a field. */
export type ExpressionKind = 'calculation' | 'relevant' | 'constraint';

/** Result of validating a single expression. */
export interface ExpressionValidationResult {
  /** True when the expression is syntactically acceptable (fail-safe biased). */
  valid: boolean;
  /** Hard error message when `valid` is false; otherwise null. */
  error: string | null;
  /** Soft advisory; the expression is still `valid` when a warning is set. */
  warning: string | null;
  /** `${field}` names referenced by the expression. */
  references: string[];
}

/**
 * Known XLSForm operators + well-known functions. Not exhaustive — used only
 * for "obvious typo" detection, not strict parsing. Mirrors the list in
 * `fe-expression-validator.js`.
 */
const KNOWN_FUNCTIONS: ReadonlySet<string> = new Set([
  'if', 'coalesce', 'concat', 'substr', 'string-length', 'contains',
  'starts-with', 'ends-with', 'regex', 'count', 'count-selected',
  'selected', 'selected-at', 'jr:choice-name', 'jr:itext',
  'position', 'number', 'int', 'decimal-date-time', 'format-date',
  'format-date-time', 'today', 'now', 'date', 'date-time',
  'round', 'pow', 'sqrt', 'abs', 'min', 'max', 'sum',
  'true', 'false', 'not', 'boolean', 'boolean-from-string',
  'indexed-repeat', 'once', 'uuid', 'random',
  'pulldata', 'distance', 'area', 'join', 'string',
  'upper-case', 'lower-case', 'substring-before', 'substring-after',
]);

/** Extract `${field_name}` references; returns the bare names. */
export function extractReferences(expr: string): string[] {
  const out: string[] = [];
  const re = /\$\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g;
  let m = re.exec(expr);
  while (m !== null) {
    if (m[1]) out.push(m[1]);
    m = re.exec(expr);
  }
  return out;
}

/**
 * Strip string literals so bracket/operator checks don't trip over parens or
 * braces inside `'hello (world)'`. Quotes are replaced by empty-quote pairs so
 * positions stay roughly aligned.
 */
export function stripStringLiterals(expr: string): string {
  return expr
    .replace(/'(?:[^'\\]|\\.)*'/g, "''")
    .replace(/"(?:[^"\\]|\\.)*"/g, '""');
}

function checkBalancedParens(stripped: string): string | null {
  let depth = 0;
  for (let i = 0; i < stripped.length; i++) {
    const c = stripped.charAt(i);
    if (c === '(') depth++;
    else if (c === ')') {
      depth--;
      if (depth < 0) return 'Unbalanced parentheses — extra ")"';
    }
  }
  if (depth > 0) return `Unbalanced parentheses — missing ${depth} ")"`;
  return null;
}

function checkBalancedFieldBraces(stripped: string): string | null {
  const opens = (stripped.match(/\$\{/g) ?? []).length;
  let idx = 0;
  let matched = 0;
  for (;;) {
    const start = stripped.indexOf('${', idx);
    if (start === -1) break;
    const end = stripped.indexOf('}', start + 2);
    if (end === -1) {
      return 'Unclosed field reference — missing "}" after "${"';
    }
    const inner = stripped.substring(start + 2, end);
    if (inner.indexOf('${') !== -1) {
      return 'Malformed field reference — nested "${" inside another';
    }
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(inner)) {
      return `Invalid field reference "\${${inner}}" — must be a simple name`;
    }
    matched++;
    idx = end + 1;
  }
  if (matched !== opens) {
    return 'Unbalanced field references — ${ / } mismatch';
  }
  return null;
}

function checkForeignOperators(stripped: string): string | null {
  // Common JS/C-family typos that do not exist in XLSForm.
  if (/==/.test(stripped)) {
    return 'Use "=" for equality, not "==" (JavaScript syntax)';
  }
  if (/&&/.test(stripped)) {
    return 'Use "and" instead of "&&"';
  }
  if (/\|\|/.test(stripped)) {
    return 'Use "or" instead of "||"';
  }
  // `!=` is valid XLSForm — intentionally not flagged.
  return null;
}

/**
 * Validate a single XLSForm expression. Fail-safe: anything genuinely
 * ambiguous returns `valid: true`. `error` is set ONLY for unambiguous
 * breakage (unbalanced brackets/braces, foreign operators, an unknown field
 * reference when `knownFieldNames` is supplied).
 *
 * @param expression  the raw expression string (may be empty / null-ish)
 * @param knownFieldNames  every field `key` available in the form; when
 *   non-empty, a `${ref}` not in the set is a hard error. Pass `[]` to skip
 *   the field-existence check.
 * @param kind  which slot the expression occupies — drives soft warnings.
 */
export function validateExpression(
  expression: string | null | undefined,
  knownFieldNames: readonly string[] = [],
  kind?: ExpressionKind,
): ExpressionValidationResult {
  const result: ExpressionValidationResult = {
    valid: true,
    error: null,
    warning: null,
    references: [],
  };
  if (expression == null) return result;
  const expr = String(expression).trim();
  if (!expr) return result; // empty = valid no-op

  const stripped = stripStringLiterals(expr);

  // 1. Balanced parentheses.
  const parenErr = checkBalancedParens(stripped);
  if (parenErr) {
    result.valid = false;
    result.error = parenErr;
    return result;
  }

  // 2. Balanced ${} field braces.
  const braceErr = checkBalancedFieldBraces(stripped);
  if (braceErr) {
    result.valid = false;
    result.error = braceErr;
    return result;
  }

  // 3. Foreign operators / typos.
  const opErr = checkForeignOperators(stripped);
  if (opErr) {
    result.valid = false;
    result.error = opErr;
    return result;
  }

  // 4. Field references exist.
  const refs = extractReferences(expr);
  result.references = refs;
  if (knownFieldNames.length) {
    const known = new Set(knownFieldNames);
    for (const ref of refs) {
      if (!known.has(ref)) {
        result.valid = false;
        result.error = `Unknown field: \${${ref}}`;
        return result;
      }
    }
  }

  // 5. Unknown-function advisory (soft — never a hard error: the function set
  //    is intentionally non-exhaustive, so an unrecognised name is a warning).
  const unknownFn = findUnknownFunction(stripped);
  if (unknownFn) {
    result.warning = `Unrecognized function "${unknownFn}()" — verify it is a supported XLSForm/XPath function`;
  }

  // 6. Kind-specific soft checks (warnings, not errors).
  if (kind === 'calculation' && refs.length === 0) {
    result.warning =
      result.warning ??
      'Calculation does not reference any other field (constant value?)';
  } else if (kind === 'relevant') {
    const looksBoolean =
      /[=<>]|(^|\s)(and|or|not)\s*\(|selected\s*\(|^\s*\$\{[a-zA-Z_][a-zA-Z0-9_]*\}\s*$/.test(
        stripped,
      );
    if (!looksBoolean && refs.length > 0) {
      result.warning =
        result.warning ??
        'Skip logic should evaluate to true/false (missing comparison?)';
    }
  }

  return result;
}

/**
 * Scan for `name(` call sites whose `name` is neither a known function nor a
 * plain XPath axis/node test. Returns the first unrecognized name, or null.
 * Heuristic only — used for the soft warning above.
 */
function findUnknownFunction(stripped: string): string | null {
  const re = /([a-zA-Z][a-zA-Z0-9_:-]*)\s*\(/g;
  let m = re.exec(stripped);
  while (m !== null) {
    const name = m[1];
    if (name && !KNOWN_FUNCTIONS.has(name)
      // XPath node tests / axes that legitimately precede `(`.
      && name !== 'text' && name !== 'node' && name !== 'comment') {
      return name;
    }
    m = re.exec(stripped);
  }
  return null;
}

/** A single problem found while validating a form's expressions. */
export interface ExpressionIssue {
  /** Form `uid` the issue belongs to. */
  formUid: string;
  /** Field `key` carrying the offending expression. */
  fieldKey: string;
  kind: ExpressionKind;
  /** True for a hard error, false for a soft warning. */
  isError: boolean;
  message: string;
}

/**
 * Validate every expression on every leaf field of a form `schema[]`.
 * Returns the collected issues. Callers decide whether a hard error blocks
 * publish or is recorded in `_warnings` — per fail-safe policy, the package
 * builder treats expression problems as warnings (the runtime evaluator is
 * the authority), not as a hard publish block.
 */
export function validateSchemaExpressions(
  formUid: string,
  schema: ReadonlyArray<unknown>,
): ExpressionIssue[] {
  const issues: ExpressionIssue[] = [];

  // Collect field keys first so `${ref}` existence can be checked.
  const fieldKeys: string[] = [];
  for (const el of schema) {
    if (!el || typeof el !== 'object') continue;
    const obj = el as Record<string, unknown>;
    if (obj.type === 'title') continue;
    if (typeof obj.key === 'string' && obj.key) fieldKeys.push(obj.key);
  }

  const check = (
    fieldKey: string,
    kind: ExpressionKind,
    expr: unknown,
  ): void => {
    if (typeof expr !== 'string' || !expr.trim()) return;
    const res = validateExpression(expr, fieldKeys, kind);
    if (!res.valid && res.error) {
      issues.push({ formUid, fieldKey, kind, isError: true, message: res.error });
    } else if (res.warning) {
      issues.push({
        formUid,
        fieldKey,
        kind,
        isError: false,
        message: res.warning,
      });
    }
  };

  for (const el of schema) {
    if (!el || typeof el !== 'object') continue;
    const obj = el as Record<string, unknown>;
    if (obj.type === 'title') continue;
    const key = typeof obj.key === 'string' ? obj.key : '';
    const validators =
      obj.validators && typeof obj.validators === 'object'
        ? (obj.validators as Record<string, unknown>)
        : {};
    check(key, 'constraint', validators.constraint);
    check(key, 'relevant', validators.relevant);
    check(key, 'calculation', obj.calculation);
  }

  return issues;
}
