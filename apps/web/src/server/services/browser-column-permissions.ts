/**
 * Browser Column Permissions — server-side, role-aware column gating for the
 * DataBrowser list pages (Spec B FN6 / §9.3).
 *
 * Each list page's `fetchData` should, server-side, omit sensitive fields
 * (PII such as email/phone) based on the session role before returning rows.
 * These helpers are pure functions with no IO so they can be unit-tested and
 * reused across every module's `fetchData`.
 */

/**
 * Per-module visibility config.
 *
 * - `allColumns`: every column key the module can return.
 * - `sensitive`: subset of `allColumns` considered PII / restricted.
 * - `rolesAllowedSensitive`: roles permitted to see the sensitive columns.
 *
 * Modules NOT present in this map default to "all columns visible" (no
 * restriction): `getVisibleColumnsForRole` returns `null` for them.
 */
export type ColumnVisibilityConfig = {
  allColumns: string[];
  sensitive: string[];
  rolesAllowedSensitive: string[];
};

/**
 * Module-keyed visibility configuration.
 *
 * Seeded entries:
 * - `beneficiaries`: hides `email`/`phone` from roles outside
 *   super_admin/admin/editor.
 * - `admin-users`: no sensitive columns; every role sees everything.
 *
 * Any module not listed here is treated as unrestricted (all columns visible).
 */
export const COLUMN_VISIBILITY: Record<string, ColumnVisibilityConfig> = {
  beneficiaries: {
    allColumns: [
      'name',
      'caseId',
      'status',
      'office',
      'category',
      'household',
      'email',
      'phone',
      'registered',
      'lastActivity',
    ],
    sensitive: ['email', 'phone'],
    rolesAllowedSensitive: ['super_admin', 'admin', 'editor'],
  },
  'admin-users': {
    allColumns: [],
    sensitive: [],
    rolesAllowedSensitive: [],
  },
};

/**
 * Resolve the visible column keys for a `moduleId` given the session `role`.
 *
 * Returns `null` to mean "no restriction / all columns visible". This happens
 * when the module has no config, the module declares no sensitive columns, or
 * the role is allowed to see the sensitive columns. When the role is
 * restricted, returns `allColumns` minus the `sensitive` set.
 *
 * Call-site usage in a `fetchData`:
 * ```ts
 * const rows = await fetchRowsFromDb(...);
 * const keys = getVisibleColumnsForRole(moduleId, role);
 * return { rows: stripHiddenColumns(rows, keys), total };
 * ```
 */
export function getVisibleColumnsForRole(
  moduleId: string,
  role: string | null,
): string[] | null {
  const config = COLUMN_VISIBILITY[moduleId];
  if (!config) return null;
  if (config.sensitive.length === 0) return null;
  if (role !== null && config.rolesAllowedSensitive.includes(role)) {
    return null;
  }
  const hidden = new Set(config.sensitive);
  return config.allColumns.filter((key) => !hidden.has(key));
}

/**
 * Strip hidden columns from each row, keeping only `visibleKeys`.
 *
 * If `visibleKeys` is `null` (no restriction, per `getVisibleColumnsForRole`),
 * the rows are returned unchanged. Otherwise each row is shallow-copied with
 * only the visible keys retained. Pure — never mutates the input rows.
 *
 * Call-site usage in a `fetchData`:
 * ```ts
 * const keys = getVisibleColumnsForRole(moduleId, role);
 * return { rows: stripHiddenColumns(rows, keys), total };
 * ```
 */
export function stripHiddenColumns<T extends Record<string, unknown>>(
  rows: T[],
  visibleKeys: string[] | null,
): T[] {
  if (visibleKeys === null) return rows;
  const allow = new Set(visibleKeys);
  return rows.map((row) => {
    const next: Record<string, unknown> = {};
    for (const key of Object.keys(row)) {
      if (allow.has(key)) next[key] = row[key];
    }
    return next as T;
  });
}
