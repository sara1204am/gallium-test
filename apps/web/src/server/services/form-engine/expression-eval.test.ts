// Form Engine — expression-eval tests.
//
// Produced by FE-3. The fixtures port the test surface of Casper's
// `form-engine-ui/lib/fe-expression-validator.js`: balanced brackets, foreign
// operators, field-reference existence, and the kind-specific soft warnings.

import { describe, expect, it } from 'vitest';
import {
  extractReferences,
  stripStringLiterals,
  validateExpression,
  validateSchemaExpressions,
} from './expression-eval';

describe('extractReferences', () => {
  it('pulls every ${field} reference', () => {
    expect(extractReferences('${a} + ${b_2} = ${c}')).toEqual(['a', 'b_2', 'c']);
  });

  it('returns [] when there are no references', () => {
    expect(extractReferences("concat('x', 'y')")).toEqual([]);
  });
});

describe('stripStringLiterals', () => {
  it('blanks out single- and double-quoted literals', () => {
    expect(stripStringLiterals("concat('a (b)', \"c }d{\")")).toBe(
      "concat('', \"\")",
    );
  });

  it('does not consume parens outside literals', () => {
    expect(stripStringLiterals("if(${a}, 'x', 'y')")).toBe("if(${a}, '', '')");
  });
});

describe('validateExpression — valid cases', () => {
  it('treats empty / null as a valid no-op', () => {
    expect(validateExpression('').valid).toBe(true);
    expect(validateExpression(null).valid).toBe(true);
    expect(validateExpression(undefined).valid).toBe(true);
  });

  it('accepts a well-formed constraint', () => {
    const r = validateExpression(
      "regex(., '^[0-9]{10}$') and . > 0",
      [],
      'constraint',
    );
    expect(r.valid).toBe(true);
    expect(r.error).toBeNull();
  });

  it('accepts a well-formed relevant with a comparison', () => {
    const r = validateExpression("${age} >= 18", ['age'], 'relevant');
    expect(r.valid).toBe(true);
    expect(r.warning).toBeNull();
  });

  it('accepts a single-field relevant truthy check', () => {
    const r = validateExpression('${has_consent}', ['has_consent'], 'relevant');
    expect(r.valid).toBe(true);
    expect(r.warning).toBeNull();
  });

  it('treats != as valid XLSForm (not a foreign operator)', () => {
    const r = validateExpression("${a} != 'x'", ['a']);
    expect(r.valid).toBe(true);
  });
});

describe('validateExpression — hard errors', () => {
  it('flags an extra closing paren', () => {
    const r = validateExpression('if(${a}))');
    expect(r.valid).toBe(false);
    expect(r.error).toMatch(/Unbalanced parentheses/);
  });

  it('flags a missing closing paren', () => {
    const r = validateExpression('if(${a}, 1, 2');
    expect(r.valid).toBe(false);
    expect(r.error).toMatch(/missing 1 "\)"/);
  });

  it('flags an unclosed field reference', () => {
    const r = validateExpression('${age + 1');
    expect(r.valid).toBe(false);
    expect(r.error).toMatch(/Unclosed field reference/);
  });

  it('flags JS-style equality ==', () => {
    const r = validateExpression("${a} == 'x'", ['a']);
    expect(r.valid).toBe(false);
    expect(r.error).toMatch(/Use "=" for equality/);
  });

  it('flags && instead of and', () => {
    const r = validateExpression('${a} && ${b}', ['a', 'b']);
    expect(r.valid).toBe(false);
    expect(r.error).toMatch(/Use "and"/);
  });

  it('flags || instead of or', () => {
    const r = validateExpression('${a} || ${b}', ['a', 'b']);
    expect(r.valid).toBe(false);
    expect(r.error).toMatch(/Use "or"/);
  });

  it('flags an unknown field reference when field names are supplied', () => {
    const r = validateExpression('${ghost} > 0', ['age', 'name']);
    expect(r.valid).toBe(false);
    expect(r.error).toBe('Unknown field: ${ghost}');
  });

  it('does NOT check field existence when no field list is given', () => {
    const r = validateExpression('${anything} > 0', []);
    expect(r.valid).toBe(true);
  });

  it('ignores parens inside string literals', () => {
    const r = validateExpression("concat('a (b', 'c)')");
    expect(r.valid).toBe(true);
  });
});

describe('validateExpression — soft warnings (fail-safe: still valid)', () => {
  it('warns on a constant calculation', () => {
    const r = validateExpression('1 + 1', [], 'calculation');
    expect(r.valid).toBe(true);
    expect(r.warning).toMatch(/does not reference any other field/);
  });

  it('warns when skip logic has no boolean-ish shape', () => {
    const r = validateExpression('${count}', ['count'], 'relevant');
    // a lone ${field} IS boolean-ish (truthy check) — no warning
    expect(r.warning).toBeNull();
    const r2 = validateExpression(
      "concat(${a}, ${b})",
      ['a', 'b'],
      'relevant',
    );
    expect(r2.valid).toBe(true);
    expect(r2.warning).toMatch(/should evaluate to true\/false/);
  });

  it('warns (not errors) on an unrecognized function', () => {
    const r = validateExpression('frobnicate(${a})', ['a']);
    expect(r.valid).toBe(true);
    expect(r.warning).toMatch(/Unrecognized function "frobnicate\(\)"/);
  });

  it('does not warn on a known function', () => {
    const r = validateExpression("coalesce(${a}, 'x')", ['a']);
    expect(r.warning).toBeNull();
  });
});

describe('validateSchemaExpressions', () => {
  it('collects an error from a broken constraint and a warning from a constant calc', () => {
    const issues = validateSchemaExpressions('aabbccdd', [
      { type: 'title', text: 'casper.formSections.s', style: 'section' },
      {
        type: 'number',
        key: 'age',
        validators: { constraint: 'if(${age}))' },
      },
      { type: 'calculate', key: 'const_field', calculation: '42' },
    ]);
    expect(issues).toHaveLength(2);
    const err = issues.find((i) => i.isError);
    expect(err).toMatchObject({
      formUid: 'aabbccdd',
      fieldKey: 'age',
      kind: 'constraint',
      isError: true,
    });
    const warn = issues.find((i) => !i.isError);
    expect(warn).toMatchObject({ fieldKey: 'const_field', kind: 'calculation' });
  });

  it('returns no issues for a clean schema', () => {
    const issues = validateSchemaExpressions('aabbccdd', [
      {
        type: 'number',
        key: 'age',
        validators: { constraint: '. >= 0', relevant: '${age} > 0' },
      },
      { type: 'text', key: 'name' },
    ]);
    expect(issues).toEqual([]);
  });

  it('flags an unknown field reference across the schema', () => {
    const issues = validateSchemaExpressions('aabbccdd', [
      { type: 'number', key: 'age', validators: { relevant: '${missing} > 0' } },
    ]);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ isError: true });
    expect(issues[0]?.message).toMatch(/Unknown field/);
  });
});
