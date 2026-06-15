import { describe, it, expect } from 'vitest';
import { reconcileResponseValues, type ReconcileField } from './schema-evolution';

describe('REQ-19 Phase 5 — reconcileResponseValues', () => {
  it('keeps values for names present in both response and current schema', () => {
    const pinned: ReconcileField[] = [{ name: 'a', type: 'text' }, { name: 'b', type: 'number' }];
    const current: ReconcileField[] = [{ name: 'a', type: 'text' }, { name: 'b', type: 'number' }];
    const r = reconcileResponseValues({ a: 'hi', b: 3 }, pinned, current);

    expect(r.values).toEqual({ a: 'hi', b: 3 });
    expect(r.added).toEqual([]);
    expect(r.removed).toEqual([]);
    expect(r.typeChanged).toEqual([]);
  });

  it('adds current-only fields with null and records them', () => {
    const pinned: ReconcileField[] = [{ name: 'a', type: 'text' }];
    const current: ReconcileField[] = [
      { name: 'a', type: 'text' },
      { name: 'newField', type: 'text' },
    ];
    const r = reconcileResponseValues({ a: 'hi' }, pinned, current);

    expect(r.values).toEqual({ a: 'hi', newField: null });
    expect(r.added).toEqual(['newField']);
    expect(r.removed).toEqual([]);
    expect(r.typeChanged).toEqual([]);
  });

  it('drops response keys not present in the current schema and records them', () => {
    const pinned: ReconcileField[] = [{ name: 'a', type: 'text' }, { name: 'gone', type: 'text' }];
    const current: ReconcileField[] = [{ name: 'a', type: 'text' }];
    const r = reconcileResponseValues({ a: 'hi', gone: 'old' }, pinned, current);

    expect(r.values).toEqual({ a: 'hi' });
    expect(r.removed).toEqual(['gone']);
    expect(r.added).toEqual([]);
    expect(r.typeChanged).toEqual([]);
  });

  it('keeps the value but records typeChanged when pinned and current types differ', () => {
    const pinned: ReconcileField[] = [{ name: 'a', type: 'text' }];
    const current: ReconcileField[] = [{ name: 'a', type: 'number' }];
    const r = reconcileResponseValues({ a: '42' }, pinned, current);

    expect(r.values).toEqual({ a: '42' });
    expect(r.typeChanged).toEqual(['a']);
    expect(r.added).toEqual([]);
    expect(r.removed).toEqual([]);
  });

  it('does NOT record typeChanged for a name that is current-only (no pinned baseline)', () => {
    const pinned: ReconcileField[] = [];
    const current: ReconcileField[] = [{ name: 'a', type: 'number' }];
    const r = reconcileResponseValues({}, pinned, current);

    expect(r.added).toEqual(['a']);
    expect(r.typeChanged).toEqual([]);
  });

  it('handles added, removed, and typeChanged simultaneously', () => {
    const pinned: ReconcileField[] = [
      { name: 'keep', type: 'text' },
      { name: 'retyped', type: 'text' },
      { name: 'dropped', type: 'text' },
    ];
    const current: ReconcileField[] = [
      { name: 'keep', type: 'text' },
      { name: 'retyped', type: 'number' },
      { name: 'fresh', type: 'date' },
    ];
    const r = reconcileResponseValues(
      { keep: 'k', retyped: '7', dropped: 'x' },
      pinned,
      current,
    );

    expect(r.values).toEqual({ keep: 'k', retyped: '7', fresh: null });
    expect(r.added).toEqual(['fresh']);
    expect(r.removed).toEqual(['dropped']);
    expect(r.typeChanged).toEqual(['retyped']);
  });

  it('preserves falsy and nullish captured values (does not treat them as missing)', () => {
    const pinned: ReconcileField[] = [
      { name: 'zero', type: 'number' },
      { name: 'empty', type: 'text' },
      { name: 'nil', type: 'text' },
      { name: 'flag', type: 'bool' },
    ];
    const current = pinned;
    const r = reconcileResponseValues(
      { zero: 0, empty: '', nil: null, flag: false },
      pinned,
      current,
    );

    expect(r.values).toEqual({ zero: 0, empty: '', nil: null, flag: false });
    expect(r.added).toEqual([]);
    expect(r.removed).toEqual([]);
  });

  it('is order-stable: added follows current-schema order, removed follows response order', () => {
    const pinned: ReconcileField[] = [
      { name: 'z', type: 'text' },
      { name: 'y', type: 'text' },
    ];
    const current: ReconcileField[] = [
      { name: 'b', type: 'text' },
      { name: 'a', type: 'text' },
    ];
    const r = reconcileResponseValues({ z: '1', y: '2' }, pinned, current);

    expect(r.removed).toEqual(['z', 'y']);
    expect(r.added).toEqual(['b', 'a']);
    expect(r.values).toEqual({ b: null, a: null });
  });

  it('does not throw on empty inputs', () => {
    const r = reconcileResponseValues({}, [], []);
    expect(r).toEqual({ values: {}, added: [], removed: [], typeChanged: [] });
  });
});
