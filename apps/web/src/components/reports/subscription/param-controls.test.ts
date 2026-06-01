import { describe, expect, it } from 'vitest';
import type { ParameterDef } from '@ga10/shared';
import { resolveControlKind, validateParam, allRequiredValid } from './param-controls';

const p = (over: Partial<ParameterDef>): ParameterDef => ({ name: 'x', type: 'string', ...over });

describe('resolveControlKind', () => {
  it('uses widget when set', () => {
    expect(resolveControlKind(p({ widget: 'entity' }))).toBe('entity');
    expect(resolveControlKind(p({ widget: 'date' }))).toBe('date');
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
});

describe('allRequiredValid', () => {
  it('true only when every param validates', () => {
    const defs = [p({ name: 'id', required: true }), p({ name: 'n', type: 'number', required: false })];
    expect(allRequiredValid(defs, { id: '', n: '' })).toBe(false);
    expect(allRequiredValid(defs, { id: 'abc', n: 'x' })).toBe(false);
    expect(allRequiredValid(defs, { id: 'abc', n: '7' })).toBe(true);
  });
});
