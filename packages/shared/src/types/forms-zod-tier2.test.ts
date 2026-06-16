import { describe, it, expect } from 'vitest';
import { buildResponseSchema } from './forms-zod';
import type { FormNode } from '../forms/nodes';

// Validation coverage for the Tier-2 field types pulled forward from the zn45
// roadmap (D-09): map / slider / time / masked-text / autocomplete /
// select-input / multiple-upload.
function schemaFor(node: FormNode) {
  return buildResponseSchema([node]);
}

describe('buildResponseSchema — Tier-2 field types', () => {
  it('time accepts HH:mm and rejects garbage', () => {
    const s = schemaFor({ name: 't', type: 'time', label: 'T' } as FormNode);
    expect(s.safeParse({ t: '09:30' }).success).toBe(true);
    expect(s.safeParse({ t: '9am' }).success).toBe(false);
    expect(s.safeParse({}).success).toBe(true); // optional
  });

  it('slider accepts a number or a [min,max] pair', () => {
    const s = schemaFor({ name: 'sl', type: 'slider', label: 'S' } as FormNode);
    expect(s.safeParse({ sl: 5 }).success).toBe(true);
    expect(s.safeParse({ sl: [2, 8] }).success).toBe(true);
    expect(s.safeParse({ sl: [2, 8, 9] }).success).toBe(false);
  });

  it('masked-text is a string', () => {
    const s = schemaFor({ name: 'm', type: 'masked-text', label: 'M' } as FormNode);
    expect(s.safeParse({ m: '(123) 456-7890' }).success).toBe(true);
  });

  it('autocomplete / select-input validate against options', () => {
    const auto = schemaFor({ name: 'a', type: 'autocomplete', label: 'A' } as FormNode);
    expect(auto.safeParse({ a: 'anything' }).success).toBe(true);
    const sel = schemaFor({
      name: 'si',
      type: 'select-input',
      label: 'SI',
      options: [{ value: 'x', label: 'X' }],
      required: true,
    } as FormNode);
    expect(sel.safeParse({ si: 'x' }).success).toBe(true);
    expect(sel.safeParse({ si: 'nope' }).success).toBe(false);
  });

  it('multiple-upload accepts an array of refs and enforces required min(1)', () => {
    const opt = schemaFor({ name: 'mu', type: 'multiple-upload', label: 'MU' } as FormNode);
    expect(opt.safeParse({ mu: [{ dmsId: 'a', url: 'u' }] }).success).toBe(true);
    expect(opt.safeParse({ mu: [] }).success).toBe(true);
    const req = schemaFor({ name: 'mu', type: 'multiple-upload', label: 'MU', required: true } as FormNode);
    expect(req.safeParse({ mu: [{ dmsId: 'a' }] }).success).toBe(true);
    expect(req.safeParse({ mu: [] }).success).toBe(false);
  });

  it('map requires a { lat, lng } point when required', () => {
    const req = schemaFor({ name: 'mp', type: 'map', label: 'MP', required: true } as FormNode);
    expect(req.safeParse({ mp: { lat: 1.5, lng: -2.5, address: 'x' } }).success).toBe(true);
    expect(req.safeParse({ mp: { lat: 1.5 } }).success).toBe(false);
    const opt = schemaFor({ name: 'mp', type: 'map', label: 'MP' } as FormNode);
    expect(opt.safeParse({}).success).toBe(true);
  });
});
