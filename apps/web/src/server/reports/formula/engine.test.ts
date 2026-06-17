import { describe, it, expect, vi } from 'vitest';

// The engine imports the AI provider policy at module load; stub it so non-AI
// tests don't touch the network. The AI branch is covered separately.
const complete = vi.fn();
vi.mock('@/server/ai/providers/policy', () => ({
  getClientForTask: () => ({ complete }),
}));

import { evaluateFormula, resolveElementFormulas, type FormulaContext } from './engine';

const ctx: FormulaContext = {
  system: {
    currentUser: { id: 'u1', name: 'Sara', email: 's@test' },
    currentDate: new Date('2026-06-02T00:00:00Z'),
    reportId: 'r1',
  },
  data: { total: 42, name: 'Ada' },
  rows: [{ amount: 10 }, { amount: 20 }, { amount: 30 }],
};

describe('evaluateFormula (FormulaResult contract, P1-5)', () => {
  it('returns { value } for a built-in aggregate (no throw)', async () => {
    const r = await evaluateFormula('SUM(rows.amount)', ctx);
    expect(r).toEqual({ value: 60 });
    expect(r.error).toBeUndefined();
  });

  it('returns { value } for COUNT(rows)', async () => {
    expect(await evaluateFormula('COUNT(rows)', ctx)).toEqual({ value: 3 });
  });

  it('returns an error (not a throw) for an unknown function', async () => {
    const r = await evaluateFormula('NOTAFUNCTION(1,2)', ctx);
    expect(r.value).toBeUndefined();
    expect(r.error).toMatch(/unknown function/i);
  });

  it('expands system tokens', async () => {
    const r = await evaluateFormula('{{currentUser.id}}', ctx);
    expect(r.value).toBe('u1');
  });

  it('returns empty value for a blank expression', async () => {
    expect(await evaluateFormula('   ', ctx)).toEqual({ value: '' });
  });

  it('evaluates a formulajs expression', async () => {
    // ROUND is a real formula.js function.
    const r = await evaluateFormula('ROUND(3.14159, 2)', ctx);
    expect(r.value).toBeCloseTo(3.14, 5);
  });
});

describe('resolveElementFormulas', () => {
  it('evaluates a formula prop', async () => {
    expect(await resolveElementFormulas('SUM(rows.amount)', undefined, ctx)).toEqual({ value: 60 });
  });

  it('falls back to a binding token', async () => {
    const r = await resolveElementFormulas(undefined, 'name', ctx);
    expect(r.value).toBe('Ada');
  });

  it('returns undefined value when neither formula nor binding is set', async () => {
    expect(await resolveElementFormulas(undefined, undefined, ctx)).toEqual({ value: undefined });
  });
});
