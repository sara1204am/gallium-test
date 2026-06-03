import { describe, expect, it } from 'vitest';
import { ROLES, isSuperAdmin } from './roles';

describe('roles', () => {
  it('ROLES.SUPER_ADMIN matches the DB role name', () => {
    expect(ROLES.SUPER_ADMIN).toBe('super_admin');
  });

  describe('isSuperAdmin', () => {
    it('returns true when the user has only super_admin', () => {
      expect(isSuperAdmin([ROLES.SUPER_ADMIN])).toBe(true);
    });

    it('returns true when super_admin is mixed with other roles', () => {
      expect(isSuperAdmin([ROLES.ADMIN, ROLES.SUPER_ADMIN])).toBe(true);
    });

    it('returns false for the legacy typo "superadmin" (no underscore)', () => {
      // Guards against a future regression of the bug this file was added to fix.
      expect(isSuperAdmin(['superadmin'])).toBe(false);
    });

    it('returns false for an empty roles list', () => {
      expect(isSuperAdmin([])).toBe(false);
    });

    it('returns false for plain admin', () => {
      expect(isSuperAdmin([ROLES.ADMIN])).toBe(false);
    });

    it('returns false for viewer / editor / auditor / developer', () => {
      for (const r of [ROLES.VIEWER, ROLES.EDITOR, ROLES.AUDITOR, ROLES.DEVELOPER]) {
        expect(isSuperAdmin([r])).toBe(false);
      }
    });

    it('accepts readonly arrays', () => {
      const roles: readonly string[] = [ROLES.SUPER_ADMIN];
      expect(isSuperAdmin(roles)).toBe(true);
    });
  });
});
