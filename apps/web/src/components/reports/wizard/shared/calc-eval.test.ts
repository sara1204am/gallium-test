import { describe, it, expect } from 'vitest';
import { evaluateCalc } from './calc-eval';

describe('evaluateCalc — arithmetic', () => {
  it('respects precedence: 1 + 2 * 3 === 7', () => {
    const r = evaluateCalc('1 + 2 * 3', {});
    expect(r).toEqual({ ok: true, value: 7 });
  });

  it('handles parentheses overriding precedence', () => {
    const r = evaluateCalc('(1 + 2) * 3', {});
    expect(r).toEqual({ ok: true, value: 9 });
  });

  it('handles division', () => {
    const r = evaluateCalc('10 / 4', {});
    expect(r).toEqual({ ok: true, value: 2.5 });
  });

  it('handles unary minus', () => {
    const r = evaluateCalc('-5 + 3', {});
    expect(r).toEqual({ ok: true, value: -2 });
  });

  it('handles exponent (**) and modulo (%)', () => {
    expect(evaluateCalc('2 ** 3', {})).toEqual({ ok: true, value: 8 });
    expect(evaluateCalc('7 % 3', {})).toEqual({ ok: true, value: 1 });
  });
});

describe('evaluateCalc — field substitution', () => {
  it('resolves a numeric row field referenced via {{key}}', () => {
    const r = evaluateCalc('{{precio}} * {{cantidad}}', { precio: 10, cantidad: 3 });
    expect(r).toEqual({ ok: true, value: 30 });
  });

  it('resolves a string row field and concatenates', () => {
    const r = evaluateCalc('{{nombre}} + " " + {{apellido}}', { nombre: 'Ada', apellido: 'Lovelace' });
    expect(r).toEqual({ ok: true, value: 'Ada Lovelace' });
  });

  it('returns ok:false when a referenced field is missing', () => {
    const r = evaluateCalc('{{precio}} + 1', {});
    expect(r.ok).toBe(false);
  });
});

describe('evaluateCalc — supported functions/methods', () => {
  it('supports Math.max / Math.round', () => {
    expect(evaluateCalc('Math.max({{a}}, {{b}})', { a: 2, b: 9 })).toEqual({ ok: true, value: 9 });
    expect(evaluateCalc('Math.round(2.6)', {})).toEqual({ ok: true, value: 3 });
  });

  it('supports string .toUpperCase() and .length', () => {
    expect(evaluateCalc('{{s}}.toUpperCase()', { s: 'hi' })).toEqual({ ok: true, value: 'HI' });
    expect(evaluateCalc('{{s}}.length', { s: 'hello' })).toEqual({ ok: true, value: 5 });
  });

  it('supports ternary with comparison', () => {
    expect(evaluateCalc('{{n}} > 5 ? "big" : "small"', { n: 9 })).toEqual({ ok: true, value: 'big' });
    expect(evaluateCalc('{{n}} > 5 ? "big" : "small"', { n: 1 })).toEqual({ ok: true, value: 'small' });
  });

  it('supports new Date(...).getFullYear()', () => {
    expect(evaluateCalc('new Date({{d}}).getFullYear()', { d: '2021-06-15' })).toEqual({ ok: true, value: 2021 });
  });
});

describe('evaluateCalc — security (no eval / no global access)', () => {
  it('rejects constructor.constructor sandbox escape', () => {
    const r = evaluateCalc('constructor.constructor("return process")()', {});
    expect(r.ok).toBe(false);
  });

  it('rejects globalThis access', () => {
    const r = evaluateCalc('globalThis', {});
    expect(r.ok).toBe(false);
  });

  it('rejects access to a disallowed property (e.g. __proto__)', () => {
    const r = evaluateCalc('{{s}}.__proto__', { s: 'x' });
    expect(r.ok).toBe(false);
  });

  it('rejects a disallowed method (e.g. constructor())', () => {
    const r = evaluateCalc('{{s}}.constructor("alert(1)")', { s: 'x' });
    expect(r.ok).toBe(false);
  });
});
