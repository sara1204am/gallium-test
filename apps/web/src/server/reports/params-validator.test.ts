import { describe, it, expect } from 'vitest';
import { buildParamsValidator, coerceParams } from './params-validator';
import type { ParameterDef } from '@ga10/shared';

describe('coerceParams', () => {
  it('coerces number / date / boolean from their string forms', () => {
    const defs: ParameterDef[] = [
      { name: 'n', type: 'number' },
      { name: 'd', type: 'date' },
      { name: 'b', type: 'boolean' },
      { name: 's', type: 'string' },
    ];
    const out = coerceParams(defs, { n: '123', d: '2026-01-01', b: 'false', s: 'hi' });
    expect(out.n).toBe(123);
    expect(out.d).toBeInstanceOf(Date);
    expect(out.b).toBe(false);
    expect(out.s).toBe('hi');
  });

  it('treats the string "true" as boolean true', () => {
    expect(coerceParams([{ name: 'b', type: 'boolean' }], { b: 'true' }).b).toBe(true);
  });

  it('leaves empty values and undeclared keys untouched', () => {
    const out = coerceParams([{ name: 'n', type: 'number' }], { n: '', other: 'x' });
    expect(out.n).toBe('');
    expect(out.other).toBe('x');
  });
});

describe('buildParamsValidator', () => {
  it('accepts the string forms of number and boolean params', () => {
    const v = buildParamsValidator([
      { name: 'n', type: 'number', required: true },
      { name: 'b', type: 'boolean', required: true },
    ]);
    expect(() => v.parse({ n: '123', b: 'true' })).not.toThrow();
  });

  it('rejects unknown keys (strict)', () => {
    const v = buildParamsValidator([{ name: 'n', type: 'string' }]);
    expect(() => v.parse({ n: 'x', extra: 1 })).toThrow();
  });

  it('allows omitting optional params', () => {
    const v = buildParamsValidator([{ name: 'n', type: 'number', required: false }]);
    expect(() => v.parse({})).not.toThrow();
  });
});
