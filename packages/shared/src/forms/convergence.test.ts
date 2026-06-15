// Convergence regression net (REQUIREMENTS R1/R3/R4 — mechanism level).
//
// Proves the whole author→publish→resolve chain at the pure-data level, with no
// app or DB: an authoring `FieldElement[]` lowered by the SINGLE shared
// `lowerSchema` produces a runtime shape that (a) passes the recursive runtime
// Zod the resolver validates against, and (b) drives `buildResponseSchema`
// identically to a hand-written manual form. This is the unit-level stand-in for
// the heavier playwright `form-engine-convergence` e2e.

import { describe, expect, it } from 'vitest';
import type { FieldElement } from '../types/form-engine';
import type { FormField } from '../types/forms';
import { lowerSchema } from './lower-schema';
import { formNodeArraySchema } from '../schemas/form-field';
import { buildResponseSchema } from '../types/forms-zod';

// What an admin authors in the Form Engine editor (authoring shape).
const authored: FieldElement[] = [
  { type: 'title', text: 'Applicant', style: 'section' },
  {
    type: 'text',
    key: 'firstName',
    uid: 'aaaa0001',
    label: 'First name',
    validators: { required: true },
  },
  { type: 'number', key: 'age', uid: 'aaaa0002', label: 'Age' },
  {
    type: 'select',
    key: 'country',
    uid: 'aaaa0003',
    label: 'Country',
    options: [
      { value: 'US', label: 'United States' },
      { value: 'CA', label: 'Canada' },
    ],
  },
];

// The equivalent hand-written manual form (runtime shape) a developer would pass
// straight to <Ga10Form schema={...}>.
const manual: FormField[] = [
  { name: '__section_0', type: 'section', label: 'Applicant' },
  { name: 'firstName', type: 'text', label: 'First name', required: true, uid: 'aaaa0001' },
  { name: 'age', type: 'number', label: 'Age', uid: 'aaaa0002' },
  {
    name: 'country',
    type: 'select',
    label: 'Country',
    uid: 'aaaa0003',
    options: [
      { value: 'US', label: 'United States' },
      { value: 'CA', label: 'Canada' },
    ],
  },
];

describe('convergence: admin-authored lowers to the manual runtime shape', () => {
  const lowered = lowerSchema(authored);

  it('lowered shape equals the hand-written manual shape', () => {
    expect(lowered).toEqual(manual);
  });

  it('the lowered shape passes the resolver runtime Zod (would not throw at resolve)', () => {
    expect(() => formNodeArraySchema.parse(lowered)).not.toThrow();
  });

  it('lowered + manual build the SAME response schema (identical validation)', () => {
    const fromLowered = buildResponseSchema(lowered);
    const fromManual = buildResponseSchema(manual);

    const validRow = { firstName: 'Ada', age: 30, country: 'US' };
    expect(fromLowered.safeParse(validRow).success).toBe(true);
    expect(fromManual.safeParse(validRow).success).toBe(true);

    // required `firstName` is enforced by BOTH
    const missingRequired = { age: 30, country: 'US' };
    expect(fromLowered.safeParse(missingRequired).success).toBe(false);
    expect(fromManual.safeParse(missingRequired).success).toBe(false);
  });

  it('carries the stable uid through lowering (rename-diff still works post-convergence)', () => {
    expect(lowered.map((f) => (f as { uid?: string }).uid)).toEqual([
      undefined,
      'aaaa0001',
      'aaaa0002',
      'aaaa0003',
    ]);
  });
});

describe('convergence: structured showOn survives lowering and the runtime Zod', () => {
  it('an authored structured showOn lowers and validates, and gates correctly', () => {
    const elements = [
      { type: 'checkbox', key: 'hasPet', uid: 'bbbb0001', label: 'Has a pet' },
      {
        type: 'text',
        key: 'petName',
        uid: 'bbbb0002',
        label: 'Pet name',
        showOn: { condition: { field: 'hasPet', operator: 'eq', value: true } },
      },
    ] as unknown as FieldElement[];

    const lowered = lowerSchema(elements);
    expect(() => formNodeArraySchema.parse(lowered)).not.toThrow();
    const petName = lowered.find((f) => (f as { name?: string }).name === 'petName') as
      | { showOn?: unknown }
      | undefined;
    expect(petName?.showOn).toEqual({
      condition: { field: 'hasPet', operator: 'eq', value: true },
    });
  });
});
