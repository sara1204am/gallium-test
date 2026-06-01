import { describe, expect, it } from 'vitest';
import type { ParameterDef } from '@ga10/shared';
import { resolveControlKind, validateParam, allParamsValid } from './param-controls';

const p = (over: Partial<ParameterDef>): ParameterDef => ({ name: 'x', type: 'string', ...over });

describe('resolveControlKind', () => {
  it('uses widget when set', () => {
    expect(resolveControlKind(p({ widget: 'entity' }))).toBe('entity');
    expect(resolveControlKind(p({ widget: 'date' }))).toBe('date');
    expect(resolveControlKind(p({ type: 'enum' }))).toBe('enum'); // sanity already covered; keep the new widget asserts below
    expect(resolveControlKind(p({ widget: 'enum' }))).toBe('enum');
    expect(resolveControlKind(p({ widget: 'boolean' }))).toBe('boolean');
    expect(resolveControlKind(p({ widget: 'number' }))).toBe('number');
    // 'text' widget overrides a non-string type:
    expect(resolveControlKind(p({ type: 'number', widget: 'text' }))).toBe('text');
  });
  it('falls back to type when widget absent or auto', () => {
    expect(resolveControlKind(p({ type: 'enum' }))).toBe('enum');
    expect(resolveControlKind(p({ type: 'number' }))).toBe('number');
    expect(resolveControlKind(p({ type: 'date', widget: 'auto' }))).toBe('date');
    expect(resolveControlKind(p({ type: 'string' }))).toBe('text');
  });
});

describe('validateParam', () => {
  it('flags required-but-empty', () => {
    expect(validateParam(p({ required: true }), '')).toBe('required');
  });
  it('passes optional empty', () => {
    expect(validateParam(p({ required: false }), '')).toBeNull();
  });
  it('flags non-numeric number', () => {
    expect(validateParam(p({ type: 'number' }), 'abc')).toBe('number');
    expect(validateParam(p({ type: 'number' }), '42')).toBeNull();
  });
  it('flags enum value outside options', () => {
    expect(validateParam(p({ type: 'enum', options: ['a', 'b'] }), 'c')).toBe('enum');
    expect(validateParam(p({ type: 'enum', options: ['a', 'b'] }), 'a')).toBeNull();
  });
  it('passes any non-empty boolean-type value', () => {
    expect(validateParam(p({ type: 'boolean' }), 'true')).toBeNull();
  });
});

describe('allParamsValid', () => {
  it('true only when every param validates', () => {
    const defs = [p({ name: 'id', required: true }), p({ name: 'n', type: 'number', required: false })];
    expect(allParamsValid(defs, { id: '', n: '' })).toBe(false);
    expect(allParamsValid(defs, { id: 'abc', n: 'x' })).toBe(false);
    expect(allParamsValid(defs, { id: 'abc', n: '7' })).toBe(true);
  });
});
