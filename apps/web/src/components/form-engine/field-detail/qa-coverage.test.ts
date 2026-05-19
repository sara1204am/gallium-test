// FE-5 — unit tests for the QA-coverage logic (FORM_QA_RULES port).

import { describe, expect, it } from 'vitest';
import {
  computeFieldCompletion,
  emptyQaBlock,
  requiredSlots,
  syncQaMirror,
} from './qa-coverage';
import type { LeafField } from '@ga10/shared';

describe('requiredSlots', () => {
  it('returns type-specific MUST slots plus the cross-cutting ones', () => {
    const slots = requiredSlots('text', 'must');
    expect(slots).toContain('maxLength');
    expect(slots).toContain('pattern');
    expect(slots).toContain('requiredDecided');
    expect(slots).toContain('labelTranslations');
    expect(slots).toContain('keyConvention');
  });

  it('exempts layout / non-input field types from MUST', () => {
    expect(requiredSlots('message', 'must')).toEqual([]);
    expect(requiredSlots('calculate', 'must')).toEqual([]);
    expect(requiredSlots('hidden', 'must')).toEqual([]);
  });

  it('uses uniform SHOULD / NICE slots', () => {
    expect(requiredSlots('text', 'should')).toEqual(requiredSlots('number', 'should'));
    expect(requiredSlots('text', 'nice')).toEqual(requiredSlots('upload', 'nice'));
  });
});

describe('computeFieldCompletion', () => {
  it('reports 0% MUST when nothing is declared', () => {
    const c = computeFieldCompletion('text', emptyQaBlock());
    expect(c.mustPct).toBe(0);
    expect(c.missing.some((m) => m.tier === 'must' && m.slot === 'maxLength')).toBe(
      true,
    );
  });

  it('counts "none" and "auto" sentinels as declared', () => {
    const qa = emptyQaBlock();
    qa.must = {
      maxLength: 100,
      pattern: 'none',
      requiredDecided: true,
      labelTranslations: 'auto',
      keyConvention: 'auto',
    };
    const c = computeFieldCompletion('text', qa);
    expect(c.mustPct).toBe(100);
  });

  it('auto-passes exempt field types at 100% MUST', () => {
    expect(computeFieldCompletion('message', emptyQaBlock()).mustPct).toBe(100);
  });

  it('computes a partial percentage', () => {
    const qa = emptyQaBlock();
    // text MUST = 2 type slots + 3 cross-cutting = 5 slots. Declare 1.
    qa.must = { maxLength: 100 };
    expect(computeFieldCompletion('text', qa).mustPct).toBe(20);
  });
});

describe('syncQaMirror', () => {
  it('mirrors the required flag into the QA MUST block', () => {
    const field: LeafField = {
      type: 'text',
      key: 'name',
      validators: { required: true },
    };
    const next = syncQaMirror(field, emptyQaBlock());
    expect(next.must.requiredDecided).toBe(true);
  });

  it('does not mutate the input QA block', () => {
    const original = emptyQaBlock();
    const field: LeafField = { type: 'number', key: 'qty', step: 2 };
    const next = syncQaMirror(field, original);
    expect(original.must.step).toBeUndefined();
    expect(next.must.step).toBe(2);
  });
});
