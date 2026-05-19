import { describe, expect, it } from 'vitest';
import { parse, ParseError, collectRefs, ALLOWED_FUNCTIONS } from './parser';
import { evaluate, toBool } from './evaluator';
import { detectCycle, evalExpr } from './index';

describe('parser — happy path', () => {
  it('parses a number literal', () => {
    expect(parse('42')).toEqual({ kind: 'num', value: 42 });
  });

  it('parses a string literal', () => {
    expect(parse("'hello'")).toEqual({ kind: 'str', value: 'hello' });
  });

  it('parses a field reference', () => {
    expect(parse('{salary}')).toEqual({ kind: 'ref', name: 'salary' });
  });

  it('parses arithmetic with correct precedence', () => {
    const ast = parse('1 + 2 * 3');
    // expect: 1 + (2 * 3)
    expect(ast).toMatchObject({
      kind: 'binary',
      op: '+',
      left: { kind: 'num', value: 1 },
      right: {
        kind: 'binary',
        op: '*',
        left: { kind: 'num', value: 2 },
        right: { kind: 'num', value: 3 },
      },
    });
  });

  it('parses left-associative arithmetic', () => {
    const ast = parse('10 - 3 - 2');
    expect(ast).toMatchObject({
      kind: 'binary',
      op: '-',
      left: {
        kind: 'binary',
        op: '-',
        left: { kind: 'num', value: 10 },
        right: { kind: 'num', value: 3 },
      },
      right: { kind: 'num', value: 2 },
    });
  });

  it('parses comparison operators', () => {
    const ast = parse('{age} >= 18');
    expect(ast).toMatchObject({ kind: 'binary', op: '>=' });
  });

  it('parses logical && with short-circuit precedence', () => {
    const ast = parse('{a} > 0 && {b} < 10');
    expect(ast).toMatchObject({ kind: 'binary', op: '&&' });
  });

  it('parses unary minus and not', () => {
    expect(parse('-5')).toMatchObject({ kind: 'unary', op: '-' });
    expect(parse('!{x}')).toMatchObject({ kind: 'unary', op: '!' });
  });

  it('parses a function call', () => {
    expect(parse('min({a}, {b}, 0)')).toMatchObject({
      kind: 'call',
      fn: 'min',
      args: [
        { kind: 'ref', name: 'a' },
        { kind: 'ref', name: 'b' },
        { kind: 'num', value: 0 },
      ],
    });
  });

  it('parses a ternary', () => {
    expect(parse('{x} > 0 ? {x} : -{x}')).toMatchObject({ kind: 'ternary' });
  });

  it('parses parenthesized expression', () => {
    expect(parse('(1 + 2) * 3')).toMatchObject({
      kind: 'binary',
      op: '*',
      left: { kind: 'binary', op: '+' },
      right: { kind: 'num', value: 3 },
    });
  });

  it('parses boolean literals', () => {
    expect(parse('true')).toEqual({ kind: 'bool', value: true });
    expect(parse('false')).toEqual({ kind: 'bool', value: false });
  });
});

describe('parser — rejects forbidden constructs', () => {
  it('rejects bare identifier (no {})', () => {
    expect(() => parse('salary * 2')).toThrow(ParseError);
  });

  it('rejects assignment', () => {
    expect(() => parse('{x} = 5')).toThrow();
  });

  it('rejects unknown function', () => {
    expect(() => parse('eval({x})')).toThrow(/not allowed/);
  });

  it('rejects property access', () => {
    expect(() => parse('{x}.foo')).toThrow();
  });

  it('rejects array indexing', () => {
    expect(() => parse('{x}[0]')).toThrow();
  });

  it('rejects unterminated string', () => {
    expect(() => parse("'unterminated")).toThrow();
  });

  it('rejects unterminated field ref', () => {
    expect(() => parse('{unterminated')).toThrow();
  });

  it('rejects empty expression', () => {
    expect(() => parse('')).toThrow();
  });

  it('rejects trailing tokens', () => {
    expect(() => parse('1 + 2 3')).toThrow();
  });
});

describe('evaluator', () => {
  it('evaluates arithmetic', () => {
    expect(evalExpr('1 + 2 * 3')).toBe(7);
    expect(evalExpr('(1 + 2) * 3')).toBe(9);
  });

  it('evaluates comparisons', () => {
    expect(evalExpr('{age} >= 18', { age: 18 })).toBe(true);
    expect(evalExpr('{age} >= 18', { age: 17 })).toBe(false);
  });

  it('evaluates logical operators with short-circuit', () => {
    expect(evalExpr('false && {x}', { x: 5 })).toBe(false);
    expect(evalExpr('true || {x}', { x: 5 })).toBe(true);
  });

  it('returns null for missing field refs', () => {
    expect(evalExpr('{missing}', {})).toBe(null);
  });

  it('concatenates strings with +', () => {
    expect(evalExpr("'a' + 'b'")).toBe('ab');
    expect(evalExpr("'count: ' + {n}", { n: 5 })).toBe('count: 5');
  });

  it('runs allowlisted functions', () => {
    expect(evalExpr('max(1, 5, 3)')).toBe(5);
    expect(evalExpr('min(1, 5, 3)')).toBe(1);
    expect(evalExpr('round({x}, 2)', { x: 1.2345 })).toBe(1.23);
    expect(evalExpr("lower('HELLO')")).toBe('hello');
    expect(evalExpr("len('hello')")).toBe(5);
    expect(evalExpr("if({a} > 0, 'yes', 'no')", { a: 1 })).toBe('yes');
  });

  it('handles ternary', () => {
    expect(evalExpr('{x} > 0 ? {x} : -{x}', { x: -5 })).toBe(5);
  });

  it('divides safely by zero', () => {
    expect(evalExpr('{a} / {b}', { a: 10, b: 0 })).toBe(0);
  });

  it('coerces booleans to numbers', () => {
    expect(evalExpr('true + 1')).toBe(2);
  });

  it('returns 0 for non-numeric string in arithmetic', () => {
    expect(evalExpr("{x} + 1", { x: 'foo' })).toBe('foo1'); // string concat takes priority
    expect(evalExpr('{x} * 2', { x: 'foo' })).toBe(0);
  });
});

describe('collectRefs', () => {
  it('collects field names from an expression', () => {
    const refs = collectRefs(parse('{a} + {b} * if({c} > 0, {d}, {e})'));
    expect([...refs].sort()).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('returns empty set when no refs', () => {
    expect(collectRefs(parse('1 + 2')).size).toBe(0);
  });
});

describe('detectCycle', () => {
  it('returns null for an acyclic graph', () => {
    const deps = new Map<string, string[]>([
      ['a', ['b']],
      ['b', ['c']],
      ['c', []],
    ]);
    expect(detectCycle(deps)).toBeNull();
  });

  it('detects a direct cycle', () => {
    const deps = new Map<string, string[]>([
      ['a', ['b']],
      ['b', ['a']],
    ]);
    const cycle = detectCycle(deps);
    expect(cycle).not.toBeNull();
    expect(cycle!.length).toBeGreaterThanOrEqual(2);
  });

  it('detects a self-cycle', () => {
    const deps = new Map<string, string[]>([['a', ['a']]]);
    expect(detectCycle(deps)).not.toBeNull();
  });
});

describe('safety — allowlist', () => {
  it('contains the 18 documented functions', () => {
    expect(ALLOWED_FUNCTIONS.size).toBe(18);
    for (const fn of ['min', 'max', 'abs', 'floor', 'ceil', 'round', 'sum', 'avg', 'if', 'coalesce', 'len', 'daysBetween', 'addDays', 'formatDate', 'parseDate', 'lower', 'upper', 'trim']) {
      expect(ALLOWED_FUNCTIONS.has(fn)).toBe(true);
    }
  });

  it('rejects classic injection patterns', () => {
    const patterns = [
      'constructor.constructor("alert(1)")()',
      'Function("alert(1)")()',
      'process.env.SECRET',
      'require("fs")',
      'globalThis',
      'this.x',
      'console.log(1)',
    ];
    for (const p of patterns) {
      expect(() => parse(p), `should reject: ${p}`).toThrow();
    }
  });
});

describe('toBool', () => {
  it('returns the expected truthiness', () => {
    expect(toBool(true)).toBe(true);
    expect(toBool(false)).toBe(false);
    expect(toBool(0)).toBe(false);
    expect(toBool(1)).toBe(true);
    expect(toBool('')).toBe(false);
    expect(toBool('x')).toBe(true);
    expect(toBool('false')).toBe(false);
    expect(toBool([])).toBe(false);
    expect(toBool([1])).toBe(true);
    expect(toBool(null)).toBe(false);
    expect(toBool(undefined)).toBe(false);
  });
});

describe('evaluate — re-execution stability', () => {
  it('produces identical outputs for identical inputs', () => {
    const ast = parse('{a} * 2 + if({b} > 0, {b}, 0)');
    const ctx = { a: 3, b: 5 };
    expect(evaluate(ast, ctx)).toBe(11);
    expect(evaluate(ast, ctx)).toBe(11);
    expect(evaluate(ast, ctx)).toBe(11);
  });
});
