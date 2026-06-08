import { describe, expect, it } from 'vitest';
import {
  getVisibleColumnsForRole,
  stripHiddenColumns,
} from './browser-column-permissions';

describe('getVisibleColumnsForRole', () => {
  it('hides email/phone from a viewer on beneficiaries', () => {
    const keys = getVisibleColumnsForRole('beneficiaries', 'viewer');
    expect(keys).not.toBeNull();
    expect(keys).not.toContain('email');
    expect(keys).not.toContain('phone');
    expect(keys).toContain('name');
    expect(keys).toContain('caseId');
  });

  it('hides email/phone from an unauthenticated (null) role on beneficiaries', () => {
    const keys = getVisibleColumnsForRole('beneficiaries', null);
    expect(keys).not.toContain('email');
    expect(keys).not.toContain('phone');
  });

  it('lets admin keep email/phone on beneficiaries (null = no restriction)', () => {
    expect(getVisibleColumnsForRole('beneficiaries', 'admin')).toBeNull();
  });

  it('lets super_admin and editor keep email/phone on beneficiaries', () => {
    expect(getVisibleColumnsForRole('beneficiaries', 'super_admin')).toBeNull();
    expect(getVisibleColumnsForRole('beneficiaries', 'editor')).toBeNull();
  });

  it('returns null for admin-users (no sensitive columns) regardless of role', () => {
    expect(getVisibleColumnsForRole('admin-users', 'viewer')).toBeNull();
    expect(getVisibleColumnsForRole('admin-users', 'admin')).toBeNull();
  });

  it('returns null (no restriction) for an unknown module', () => {
    expect(getVisibleColumnsForRole('something-else', 'viewer')).toBeNull();
  });
});

describe('stripHiddenColumns', () => {
  it('passes rows through unchanged when visibleKeys is null', () => {
    const rows = [{ name: 'A', email: 'a@x.com' }];
    expect(stripHiddenColumns(rows, null)).toBe(rows);
  });

  it('retains only the visible keys on each row', () => {
    const rows = [
      { name: 'A', email: 'a@x.com', phone: '111' },
      { name: 'B', email: 'b@x.com', phone: '222' },
    ];
    const result = stripHiddenColumns(rows, ['name']);
    expect(result).toEqual([{ name: 'A' }, { name: 'B' }]);
  });

  it('does not mutate the input rows', () => {
    const rows = [{ name: 'A', email: 'a@x.com' }];
    stripHiddenColumns(rows, ['name']);
    expect(rows[0]).toEqual({ name: 'A', email: 'a@x.com' });
  });

  it('ignores visible keys that are absent from a row', () => {
    const rows = [{ name: 'A' }];
    expect(stripHiddenColumns(rows, ['name', 'email'])).toEqual([{ name: 'A' }]);
  });
});
