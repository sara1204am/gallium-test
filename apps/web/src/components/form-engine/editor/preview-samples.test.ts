// Form Engine — Sample-value generator unit tests.
//
// `generateSampleValues` is a pure function consumed by the Preview drawer.
// These tests pin the per-type rules + determinism contract so we catch
// regressions if the prototype's behaviour drifts:
//
//   • section / message / calculate / hidden contribute no key.
//   • number respects the field's `min` / `max` validators.
//   • rating returns an integer in 1..5.
//   • select / radio pick from `options`; multiselect returns a 1-3 item subset.
//   • switch / consent / checkbox return booleans.
//   • file / image / signature return null.
//   • Same seed + same schema ⇒ identical output (deterministic re-rolls).
//   • Different seeds ⇒ different output (with high probability).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FormField } from '@ga10/shared';
import { generateSampleValues } from './preview-samples';

// Date/datetime sample fields anchor to `Date.now()`, so the generator is only
// deterministic GIVEN a fixed clock. Freeze it so the "same seed → identical
// output" assertions can't straddle a millisecond boundary (was an intermittent
// flake under busy full-suite runs).
beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
});
afterEach(() => {
  vi.restoreAllMocks();
});

const SCHEMA: FormField[] = [
  { name: '__sec', type: 'section', label: 'Personal' },
  { name: 'full_name', type: 'text', label: 'Full name' },
  { name: 'bio', type: 'textarea', label: 'Bio' },
  {
    name: 'age',
    type: 'number',
    label: 'Age',
    validators: [
      { kind: 'min', args: { min: 18 } },
      { kind: 'max', args: { max: 30 } },
    ],
  },
  { name: 'email', type: 'email', label: 'Email' },
  { name: 'phone', type: 'phone', label: 'Phone' },
  { name: 'when', type: 'date', label: 'When' },
  { name: 'started', type: 'datetime', label: 'Started' },
  {
    name: 'license',
    type: 'select',
    label: 'License',
    options: [
      { value: 'b', label: 'Barber' },
      { value: 'c', label: 'Cosmetologist' },
    ],
  },
  {
    name: 'pref',
    type: 'radio',
    label: 'Preference',
    options: [
      { value: 'a', label: 'A' },
      { value: 'b', label: 'B' },
    ],
  },
  {
    name: 'tags',
    type: 'multiselect',
    label: 'Tags',
    options: [
      { value: 'x', label: 'X' },
      { value: 'y', label: 'Y' },
      { value: 'z', label: 'Z' },
    ],
  },
  { name: 'agree', type: 'checkbox', label: 'Agree' },
  { name: 'notify', type: 'switch', label: 'Notify' },
  { name: 'consent', type: 'consent', label: 'Consent' },
  { name: 'stars', type: 'rating', label: 'Stars' },
  { name: 'avatar', type: 'image', label: 'Avatar' },
  { name: 'license_file', type: 'file', label: 'License file' },
  { name: 'sig', type: 'signature', label: 'Signature' },
  { name: '__msg', type: 'message', label: 'A note' },
  { name: '__calc', type: 'calculate', label: 'Sum' },
  { name: '__hidden', type: 'hidden', label: 'h' },
];

describe('generateSampleValues', () => {
  it('omits non-data field types (section/message/calculate/hidden)', () => {
    const v = generateSampleValues(SCHEMA, 1);
    expect(v.__sec).toBeUndefined();
    expect(v.__msg).toBeUndefined();
    expect(v.__calc).toBeUndefined();
    expect(v.__hidden).toBeUndefined();
  });

  it('produces a string for text / textarea', () => {
    const v = generateSampleValues(SCHEMA, 7);
    expect(typeof v.full_name).toBe('string');
    expect(typeof v.bio).toBe('string');
    expect((v.full_name as string).length).toBeGreaterThan(0);
  });

  it('respects number bounds from validators (min/max)', () => {
    for (let seed = 0; seed < 50; seed++) {
      const v = generateSampleValues(SCHEMA, seed);
      const n = v.age as number;
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThanOrEqual(18);
      expect(n).toBeLessThanOrEqual(30);
    }
  });

  it('produces an email that looks like an email', () => {
    const v = generateSampleValues(SCHEMA, 11);
    expect(v.email).toMatch(/.+@example\.com$/);
  });

  it('produces a phone that looks like a phone', () => {
    const v = generateSampleValues(SCHEMA, 13);
    expect(v.phone).toMatch(/^\+1 555 0\d{3}$/);
  });

  it('produces ISO date and datetime strings', () => {
    const v = generateSampleValues(SCHEMA, 17);
    expect(v.when).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(v.started).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('picks a single option from select / radio', () => {
    const v = generateSampleValues(SCHEMA, 23);
    expect(['b', 'c']).toContain(v.license);
    expect(['a', 'b']).toContain(v.pref);
  });

  it('returns a 1-3 element subset for multiselect', () => {
    const v = generateSampleValues(SCHEMA, 29);
    expect(Array.isArray(v.tags)).toBe(true);
    const arr = v.tags as string[];
    expect(arr.length).toBeGreaterThanOrEqual(1);
    expect(arr.length).toBeLessThanOrEqual(3);
    for (const x of arr) expect(['x', 'y', 'z']).toContain(x);
    expect(new Set(arr).size).toBe(arr.length); // unique
  });

  it('returns booleans for switch / consent / checkbox', () => {
    const v = generateSampleValues(SCHEMA, 31);
    expect(typeof v.agree).toBe('boolean');
    expect(typeof v.notify).toBe('boolean');
    expect(typeof v.consent).toBe('boolean');
  });

  it('returns 1..5 for rating', () => {
    for (let seed = 0; seed < 30; seed++) {
      const v = generateSampleValues(SCHEMA, seed);
      const r = v.stars as number;
      expect(r).toBeGreaterThanOrEqual(1);
      expect(r).toBeLessThanOrEqual(5);
    }
  });

  it('returns null for file / image / signature (empty state)', () => {
    const v = generateSampleValues(SCHEMA, 41);
    expect(v.avatar).toBeNull();
    expect(v.license_file).toBeNull();
    expect(v.sig).toBeNull();
  });

  it('is deterministic — same seed yields identical output', () => {
    const a = generateSampleValues(SCHEMA, 12345);
    const b = generateSampleValues(SCHEMA, 12345);
    expect(b).toEqual(a);
  });

  it('reacts to seed changes', () => {
    const a = generateSampleValues(SCHEMA, 100);
    const b = generateSampleValues(SCHEMA, 200);
    // It's extremely unlikely (but not impossible) that ALL fields collide.
    expect(b).not.toEqual(a);
  });

  it('produces non-empty sample values for Tier-2 field types', () => {
    const tier2: FormField[] = [
      { name: 'mask', type: 'masked-text', label: 'Masked' },
      { name: 'clock', type: 'time', label: 'Time' },
      { name: 'level', type: 'slider', label: 'Level', validators: [
        { kind: 'min', args: { min: 0 } },
        { kind: 'max', args: { max: 10 } },
      ] },
      { name: 'auto', type: 'autocomplete', label: 'Autocomplete' },
      { name: 'casc', type: 'select-input', label: 'Cascading', options: [
        { value: 'a', label: 'A' },
        { value: 'b', label: 'B' },
      ] },
    ];
    const v = generateSampleValues(tier2, 5);
    expect(typeof v.mask).toBe('string');
    expect((v.mask as string).length).toBeGreaterThan(0);
    expect(v.clock).toMatch(/^\d{2}:\d{2}$/);
    expect(Number.isInteger(v.level)).toBe(true);
    expect(v.level).toBeGreaterThanOrEqual(0);
    expect(v.level).toBeLessThanOrEqual(10);
    expect(typeof v.auto).toBe('string');
    expect(['a', 'b']).toContain(v.casc);
  });

  it('does not include sample values for fields with empty option lists if non-empty was required', () => {
    const noOpts: FormField[] = [
      { name: 'pick', type: 'select', label: 'Pick' },
    ];
    const v = generateSampleValues(noOpts, 1);
    expect(v.pick).toBe('');
  });
});
