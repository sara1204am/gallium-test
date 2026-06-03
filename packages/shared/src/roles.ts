// Canonical role identifiers used by the JWT `roles` claim, the Casbin policy
// `v0` subject, the `role_mapping` table, and every server/client role check.
//
// The `super_admin` literal (with underscore) is the form that lives in the
// `role.name` column and is the value the `role_mapping` join returns. Code
// MUST go through these constants — never spell the literal inline — so a
// future rename touches one place.
//
// Casbin wraps the role with a `role:` prefix in `apps/web/src/server/auth/acl.ts`,
// so the policy row reads `role:super_admin` (not `super_admin`).
export const ROLES = {
  SUPER_ADMIN: 'super_admin',
  ADMIN: 'admin',
  DEVELOPER: 'developer',
  EDITOR: 'editor',
  VIEWER: 'viewer',
  AUDITOR: 'auditor',
  BENEFICIARY: 'beneficiary',
} as const;

export type Role = (typeof ROLES)[keyof typeof ROLES];

export const isSuperAdmin = (roles: readonly string[]): boolean =>
  roles.includes(ROLES.SUPER_ADMIN);
