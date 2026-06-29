import { describe, it, expect } from 'vitest';
import { computeImpact, type AiChange } from './ai-impact';

const edit: AiChange = { kind: 'edit', elementType: 'text', aspects: ['size'] };
const add: AiChange = { kind: 'add', elementType: 'chart' };
const remove: AiChange = { kind: 'remove', elementType: 'table' };

describe('computeImpact', () => {
  it('a single edit is local (applies directly)', () => {
    expect(computeImpact([edit]).level).toBe('local');
  });

  it('two edits become partial', () => {
    expect(computeImpact([edit, edit]).level).toBe('partial');
  });

  it('adding one element is partial', () => {
    const i = computeImpact([add]);
    expect(i.added).toBe(1);
    expect(i.level).toBe('partial');
  });

  it('a removal escalates to at least medium', () => {
    expect(computeImpact([remove]).level).toBe('medium');
  });

  it('two removals (or a large batch) is global', () => {
    expect(computeImpact([remove, remove]).level).toBe('global');
    expect(computeImpact(Array.from({ length: 8 }, () => edit)).level).toBe('global');
  });

  it('counts each kind', () => {
    const i = computeImpact([edit, add, add, remove]);
    expect(i).toMatchObject({ modified: 1, added: 2, removed: 1 });
  });
});
