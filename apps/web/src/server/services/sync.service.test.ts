// Unit tests for the per-field 3-way merge — the heart of SyncEngine v3.
// Covers every branch of §3.1 (SYNC_ENGINE_DESIGN.md):
//
//   base == current && current != proposed → accept proposed
//   base != current && current == proposed → drop (idempotent other writer)
//   base != current && proposed == base    → drop (this client never changed it)
//   base != current && current != proposed → CONFLICT
//   all three equal                         → drop (no-op)
import { describe, expect, it } from 'vitest';
import { threeWayMerge } from './sync.service';

describe('threeWayMerge', () => {
  it('accepts a clean change (no concurrent edit)', () => {
    const out = threeWayMerge(
      { firstName: 'Jane' },
      { firstName: 'Jane' },
      { firstName: 'Janet' },
    );
    expect(out.accept).toEqual({ firstName: 'Janet' });
    expect(out.drop).toEqual([]);
    expect(out.conflicts).toEqual([]);
  });

  it('drops a redundant change (other writer made the same edit)', () => {
    const out = threeWayMerge(
      { firstName: 'Jane' },
      { firstName: 'Janet' },
      { firstName: 'Janet' },
    );
    expect(out.accept).toEqual({});
    expect(out.drop).toEqual(['firstName']);
    expect(out.conflicts).toEqual([]);
  });

  it('drops a no-change patch (this client never changed it)', () => {
    const out = threeWayMerge(
      { firstName: 'Jane' },
      { firstName: 'Janet' },
      { firstName: 'Jane' },
    );
    expect(out.accept).toEqual({});
    expect(out.drop).toEqual(['firstName']);
    expect(out.conflicts).toEqual([]);
  });

  it('surfaces a true conflict (three-way divergence)', () => {
    const out = threeWayMerge(
      { firstName: 'Jane' },
      { firstName: 'Janet' },
      { firstName: 'Joan' },
    );
    expect(out.accept).toEqual({});
    expect(out.drop).toEqual([]);
    expect(out.conflicts).toEqual([
      { field: 'firstName', baseValue: 'Jane', currentValue: 'Janet', proposedValue: 'Joan' },
    ]);
  });

  it('drops no-op when all three are equal', () => {
    const out = threeWayMerge(
      { firstName: 'Jane' },
      { firstName: 'Jane' },
      { firstName: 'Jane' },
    );
    expect(out.accept).toEqual({});
    expect(out.drop).toEqual(['firstName']);
    expect(out.conflicts).toEqual([]);
  });

  it('handles two fields independently — accept one, conflict on the other', () => {
    const out = threeWayMerge(
      { firstName: 'Jane', cityCt: 'Madrid' },
      { firstName: 'Jane', cityCt: 'Barcelona' },
      { firstName: 'Janet', cityCt: 'Valencia' },
    );
    expect(out.accept).toEqual({ firstName: 'Janet' });
    expect(out.drop).toEqual([]);
    expect(out.conflicts).toEqual([
      { field: 'cityCt', baseValue: 'Madrid', currentValue: 'Barcelona', proposedValue: 'Valencia' },
    ]);
  });

  it('treats null and undefined as distinct (defensive against partial patches)', () => {
    const out = threeWayMerge(
      { email: 'a@x.com' },
      { email: null },
      { email: 'b@x.com' },
    );
    expect(out.conflicts).toEqual([
      { field: 'email', baseValue: 'a@x.com', currentValue: null, proposedValue: 'b@x.com' },
    ]);
  });

  it('compares dates by getTime, not by reference', () => {
    const d1 = new Date('2026-01-01');
    const d1Copy = new Date('2026-01-01');
    const d2 = new Date('2026-06-01');
    const out = threeWayMerge(
      { birthDate: d1 },
      { birthDate: d1Copy }, // same instant, different reference
      { birthDate: d2 },
    );
    // base eq current, current != proposed → accept proposed
    expect(out.accept).toEqual({ birthDate: d2 });
    expect(out.conflicts).toEqual([]);
  });

  it('deep-compares objects via JSON.stringify (object-equal stays a no-op)', () => {
    const out = threeWayMerge(
      { meta: { a: 1, b: 2 } },
      { meta: { a: 1, b: 2 } }, // structurally equal, different reference
      { meta: { a: 1, b: 2 } },
    );
    expect(out.accept).toEqual({});
    expect(out.drop).toEqual(['meta']);
  });

  it('ignores fields not present in proposed (partial patches)', () => {
    const out = threeWayMerge(
      { firstName: 'Jane', lastName: 'Doe' },
      { firstName: 'Janet', lastName: 'Doe' },
      { lastName: 'Smith' }, // doesn't touch firstName
    );
    expect(out.accept).toEqual({ lastName: 'Smith' });
    expect(out.conflicts).toEqual([]);
  });
});
