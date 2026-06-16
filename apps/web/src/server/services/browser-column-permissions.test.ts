import { describe, expect, it } from 'vitest';
import {
  getHiddenColumnsForRole,
  pickEffectiveRole,
  stripHiddenColumns,
} from './browser-column-permissions';

describe('pickEffectiveRole', () => {
  it('picks the highest-privilege role', () => {
    expect(pickEffectiveRole(['viewer', 'admin'])).toBe('admin');
    expect(pickEffectiveRole(['viewer'])).toBe('viewer');
    expect(pickEffectiveRole([])).toBeNull();
    expect(pickEffectiveRole(undefined)).toBeNull();
  });
});

describe('getHiddenColumnsForRole', () => {
  it('hides email from a viewer / unauthenticated on beneficiaries', () => {
    expect(getHiddenColumnsForRole('beneficiaries', 'viewer')).toEqual(['email']);
    expect(getHiddenColumnsForRole('beneficiaries', null)).toEqual(['email']);
  });

  it('reveals email for super_admin/admin/editor', () => {
    expect(getHiddenColumnsForRole('beneficiaries', 'super_admin')).toEqual([]);
    expect(getHiddenColumnsForRole('beneficiaries', 'admin')).toEqual([]);
    expect(getHiddenColumnsForRole('beneficiaries', 'editor')).toEqual([]);
  });

  it('returns [] (no restriction) for an unknown module', () => {
    expect(getHiddenColumnsForRole('something-else', 'viewer')).toEqual([]);
  });
});

describe('stripHiddenColumns', () => {
  const rows = [
    { id: 'a', name: 'A', email: 'a@x.com' },
    { id: 'b', name: 'B', email: 'b@x.com' },
  ];

  it('passes rows through unchanged when nothing to hide', () => {
    expect(stripHiddenColumns(rows, [])).toBe(rows);
  });

  it('removes only the sensitive keys, preserving id and others', () => {
    expect(stripHiddenColumns(rows, ['email'])).toEqual([
      { id: 'a', name: 'A' },
      { id: 'b', name: 'B' },
    ]);
  });

  it('never strips id even if listed', () => {
    expect(stripHiddenColumns(rows, ['id'])).toBe(rows);
  });

  it('does not mutate the input rows', () => {
    stripHiddenColumns(rows, ['email']);
    expect(rows[0]).toEqual({ id: 'a', name: 'A', email: 'a@x.com' });
  });
});
