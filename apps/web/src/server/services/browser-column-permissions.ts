/**
 * Browser Column Permissions — server-side, role-aware column gating for the
 * DataBrowser list pages (Spec B FN6 / §9.3).
 *
 * The list service strips sensitive fields (PII such as email/phone) from each
 * row before returning them, based on the caller's role. Keys are the **DTO
 * field names** the rows actually carry (firstName/email/...), so stripping is a
 * deny-list: only the sensitive fields are removed and every other field
 * (notably `id`) is preserved. Pure functions, no IO — unit-testable and reused
 * across every module via `createListService`.
 */

/**
 * Per-module visibility config.
 *
 * - `sensitive`: DTO field names considered PII / restricted.
 * - `rolesAllowedSensitive`: roles permitted to see the sensitive fields.
 *
 * Modules NOT present in this map are unrestricted (no stripping).
 */
export interface ColumnVisibilityConfig {
  sensitive: string[];
  rolesAllowedSensitive: string[];
}

export const COLUMN_VISIBILITY: Record<string, ColumnVisibilityConfig> = {
  beneficiaries: {
    // DTO fields on BeneficiaryRow that are PII. (`phone` is not in the list
    // projection; add it here if it ever joins the row.)
    sensitive: ['email'],
    rolesAllowedSensitive: ['super_admin', 'admin', 'editor'],
  },
};

// Most-privileged-first; used to pick a single effective role from a role set.
const ROLE_PRIORITY = ['super_admin', 'admin', 'editor', 'auditor', 'viewer', 'beneficiary'];

/** Pick the highest-privilege role from a role set (or null when empty). */
export function pickEffectiveRole(roles: string[] | undefined): string | null {
  if (!roles || roles.length === 0) return null;
  for (const r of ROLE_PRIORITY) if (roles.includes(r)) return r;
  return roles[0] ?? null;
}

/**
 * Sensitive DTO fields to strip for `moduleId` given the caller's `role`.
 * Returns `[]` (strip nothing) when the module is unrestricted or the role is
 * allowed to see the sensitive fields.
 */
export function getHiddenColumnsForRole(moduleId: string, role: string | null): string[] {
  const config = COLUMN_VISIBILITY[moduleId];
  if (!config || config.sensitive.length === 0) return [];
  if (role !== null && config.rolesAllowedSensitive.includes(role)) return [];
  return config.sensitive;
}

/**
 * Strip the given sensitive keys from each row (deny-list). Returns rows
 * unchanged when `hiddenKeys` is empty. `id` is always preserved. Pure — never
 * mutates the input rows.
 */
export function stripHiddenColumns<T extends Record<string, unknown>>(
  rows: T[],
  hiddenKeys: string[],
): T[] {
  if (hiddenKeys.length === 0) return rows;
  const deny = new Set(hiddenKeys.filter((k) => k !== 'id'));
  if (deny.size === 0) return rows;
  return rows.map((row) => {
    const next: Record<string, unknown> = {};
    for (const key of Object.keys(row)) {
      if (!deny.has(key)) next[key] = row[key];
    }
    return next as T;
  });
}
