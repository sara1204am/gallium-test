// FE-5 — unit tests for the XLSForm expression validator.
//
// Fixtures mirror the cases in casper-zn45/.../fe-expression-validator.js.

import { describe, expect, it } from 'vitest';
import { extractReferences, validateExpression } from './expression-validator';

const KNOWN = new Set(['age', 'household_size', 'marital_status']);

describe('extractReferences', () => {
  it('pulls every ${field} reference', () => {
    expect(extractReferences('${age} > 18 and ${household_size} > 1')).toEqual([
      'age',
      'household_size',
    ]);
  });

  it('returns an empty list for a literal expression', () => {
    expect(extractReferences("'constant'")).toEqual([]);
  });
});

describe('validateExpression', () => {
  it('accepts a well-formed constraint', () => {
    const r = validateExpression('${age} >= 18', KNOWN, 'constraint');
    expect(r.valid).toBe(true);
    expect(r.errorKey).toBeNull();
    expect(r.references).toEqual(['age']);
  });

  it('treats an empty expression as valid', () => {
    expect(validateExpression('', KNOWN, 'relevant').valid).toBe(true);
    expect(validateExpression(null, KNOWN, 'calculation').valid).toBe(true);
  });

  it('flags unbalanced parentheses', () => {
    const r = validateExpression('if(${age} > 18, 1, 2', KNOWN, 'calculation');
    expect(r.valid).toBe(false);
    expect(r.errorKey).toBe('missingParens');
    expect(r.missingCount).toBe(1);
  });

  it('flags an extra closing parenthesis', () => {
    const r = validateExpression('${age})', KNOWN, 'constraint');
    expect(r.valid).toBe(false);
    expect(r.errorKey).toBe('extraParen');
  });

  it('flags an unclosed field reference', () => {
    const r = validateExpression('${age', KNOWN, 'constraint');
    expect(r.valid).toBe(false);
    expect(r.errorKey).toBe('unclosedRef');
  });

  it('flags JavaScript-style operators', () => {
    expect(validateExpression('${age} == 18', KNOWN, 'constraint').errorKey).toBe(
      'jsEquality',
    );
    expect(
      validateExpression('${age} > 1 && ${age} < 9', KNOWN, 'relevant').errorKey,
    ).toBe('jsAnd');
    expect(
      validateExpression('${age} < 1 || ${age} > 9', KNOWN, 'relevant').errorKey,
    ).toBe('jsOr');
  });

  it('flags an unknown field reference', () => {
    const r = validateExpression('${unknown_field} = 1', KNOWN, 'constraint');
    expect(r.valid).toBe(false);
    expect(r.errorKey).toBe('unknownField');
    expect(r.unknownField).toBe('unknown_field');
  });

  it('does not check references when no known fields are supplied', () => {
    const r = validateExpression('${anything} = 1', new Set(), 'constraint');
    expect(r.valid).toBe(true);
  });

  it('warns about a calculation with no field references', () => {
    const r = validateExpression('42', KNOWN, 'calculation');
    expect(r.valid).toBe(true);
    expect(r.warningKey).toBe('constantCalc');
  });

  it('warns about non-boolean skip logic', () => {
    const r = validateExpression('${age}, ${household_size}', KNOWN, 'relevant');
    expect(r.warningKey).toBe('nonBooleanRelevant');
  });

  it('does not warn on a single-field truthy relevance check', () => {
    const r = validateExpression('${age}', KNOWN, 'relevant');
    expect(r.valid).toBe(true);
    expect(r.warningKey).toBeNull();
  });

  it('ignores parentheses inside string literals', () => {
    const r = validateExpression("${marital_status} = 'married (legal)'", KNOWN, 'constraint');
    expect(r.valid).toBe(true);
  });
});
