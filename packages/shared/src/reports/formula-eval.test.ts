import { describe, it, expect } from 'vitest';
import { evalElementFormula } from './formula-eval';

const rows = [
  { amount: 100, qty: 2, name: 'A' },
  { amount: 50, qty: 1, name: 'B' },
  { amount: 30, qty: 4, name: 'C' },
];

describe('evalElementFormula — aggregates', () => {
  it('SUM over a datasource field (alias is decorative: ds. == rows.)', () => {
    expect(evalElementFormula('SUM(ds.amount)', rows)).toEqual({ value: 180 });
    expect(evalElementFormula('SUM(rows.amount)', rows)).toEqual({ value: 180 });
  });

  it('AVG(ds.field) — the exact form the assisted builder emits', () => {
    // Regression for the real bug: AVG(ds.saldo) used to fall through to formula.js
    // as AVG("ds.saldo") and produce a wrong value.
    expect(evalElementFormula('AVG(ds.saldo)', [{ saldo: 1250.75 }, { saldo: 0 }, { saldo: 980.5 }]))
      .toEqual({ value: (1250.75 + 0 + 980.5) / 3 });
  });

  it('COUNT(alias) counts the rows', () => {
    expect(evalElementFormula('COUNT(ds)', rows)).toEqual({ value: 3 });
  });

  it('MIN / MAX over a field', () => {
    expect(evalElementFormula('MIN(ds.amount)', rows)).toEqual({ value: 30 });
    expect(evalElementFormula('MAX(ds.amount)', rows)).toEqual({ value: 100 });
  });

  it('FIRST / LAST read the edge rows', () => {
    expect(evalElementFormula('FIRST(ds.name)', rows)).toEqual({ value: 'A' });
    expect(evalElementFormula('LAST(ds.name)', rows)).toEqual({ value: 'C' });
  });

  it('coerces numeric strings and ignores non-numeric in SUM', () => {
    const mixed = [{ x: '10' }, { x: 'oops' }, { x: 5 }];
    expect(evalElementFormula('SUM(ds.x)', mixed)).toEqual({ value: 15 });
  });

  it('empty rows → SUM 0, COUNT 0', () => {
    expect(evalElementFormula('SUM(ds.amount)', [])).toEqual({ value: 0 });
    expect(evalElementFormula('COUNT(ds)', [])).toEqual({ value: 0 });
  });
});

describe('evalElementFormula — arithmetic / refs (first row)', () => {
  it('evaluates {{field}} arithmetic against the first row', () => {
    expect(evalElementFormula('{{amount}} * {{qty}}', rows)).toEqual({ value: 200 });
  });

  it('blank formula yields an empty string', () => {
    expect(evalElementFormula('   ', rows)).toEqual({ value: '' });
  });
});

describe('evalElementFormula — out of scope → null (caller falls back)', () => {
  it('returns null for formula.js functions it does not implement', () => {
    expect(evalElementFormula('ROUND(3.14159, 2)', rows)).toBeNull();
  });

  it('returns null for system tokens', () => {
    expect(evalElementFormula('{{currentDate}}', rows)).toBeNull();
  });

  it('returns null for AI expressions', () => {
    expect(evalElementFormula('AI.summarize(notes)', rows)).toBeNull();
  });

  it('returns null for a pathologically long formula (defense-in-depth cap)', () => {
    expect(evalElementFormula(`SUM(ds.amount)${'+0'.repeat(3000)}`, rows)).toBeNull();
  });

  it('still evaluates a normal-length formula (cap is generous)', () => {
    expect(evalElementFormula('{{amount}} * {{qty}}', rows)).toEqual({ value: 200 });
  });
});
