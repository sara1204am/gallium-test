// Form Engine — Editor reference-aware key rename.
//
// When a leaf field's `key` is renamed (`old` → `new`), every expression in the
// rest of the form that references the old name by the shared `{key}` token
// syntax must be rewritten so the form keeps validating. Expressions live in
// three string slots on a `LeafField`: `validators.constraint`,
// `validators.relevant`, and `calculation`.
//
// Pure + side-effect free (no React, no I/O) so it is unit-testable in
// isolation and can run inside a single atomic editor state update.

import { isLeafField, type FormElement } from '@ga10/shared';

/** Escape regex metacharacters so an arbitrary key is matched literally. */
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Build a matcher for a `{key}` token: an opening brace, optional inner
 * whitespace, the exact (escaped) key, optional whitespace, a closing brace.
 * Exact-name only — `{oldGroup}` is NOT matched when renaming `old`.
 */
function tokenRegExp(key: string): RegExp {
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
  // Safe: `key` is passed through `escapeRegExp` first, so every metacharacter is
  // matched literally. The surrounding pattern is a fixed, linear `\{\s*…\s*\}`
  // shape with no nested quantifiers — not vulnerable to ReDoS or injection.
  return new RegExp(`\\{\\s*${escapeRegExp(key)}\\s*\\}`, 'g'); // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
}

/**
 * Rewrite a single expression string, replacing every `{oldKey}` token with
 * `{newKey}`. Returns the new string plus how many tokens were rewritten.
 */
function rewriteExpression(
  expr: string,
  matcher: RegExp,
  newKey: string,
): { value: string; count: number } {
  let count = 0;
  const value = expr.replace(matcher, () => {
    count += 1;
    return `{${newKey}}`;
  });
  return { value, count };
}

/**
 * Rewrite every `{oldKey}` reference to `{newKey}` across the expression slots
 * (`validators.constraint`, `validators.relevant`, `calculation`) of EVERY
 * element other than the one being renamed is irrelevant here — we rewrite all
 * elements' expressions, since an element never references its own key.
 *
 * Returns a new `elements` array (only the elements that changed are cloned)
 * and the total number of references rewritten.
 */
export function renameKeyInElements(
  elements: FormElement[],
  oldKey: string,
  newKey: string,
): { elements: FormElement[]; refsRewritten: number } {
  // No-op fast paths: nothing to rewrite when the key is unchanged or empty.
  if (oldKey === newKey || oldKey.length === 0) {
    return { elements, refsRewritten: 0 };
  }

  const matcher = tokenRegExp(oldKey);
  let refsRewritten = 0;

  const next = elements.map((element) => {
    if (!isLeafField(element)) return element;

    let changed = false;
    const updated = { ...element };

    const validators = element.validators;
    if (validators) {
      let nextValidators = validators;

      if (typeof validators.constraint === 'string') {
        const r = rewriteExpression(validators.constraint, matcher, newKey);
        if (r.count > 0) {
          refsRewritten += r.count;
          nextValidators = { ...nextValidators, constraint: r.value };
          changed = true;
        }
      }

      if (typeof validators.relevant === 'string') {
        const r = rewriteExpression(validators.relevant, matcher, newKey);
        if (r.count > 0) {
          refsRewritten += r.count;
          nextValidators = { ...nextValidators, relevant: r.value };
          changed = true;
        }
      }

      if (nextValidators !== validators) updated.validators = nextValidators;
    }

    if (typeof element.calculation === 'string') {
      const r = rewriteExpression(element.calculation, matcher, newKey);
      if (r.count > 0) {
        refsRewritten += r.count;
        updated.calculation = r.value;
        changed = true;
      }
    }

    return changed ? updated : element;
  });

  return { elements: refsRewritten > 0 ? next : elements, refsRewritten };
}
